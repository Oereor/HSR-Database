import type { RelicSlot } from '../../domain/types.js';
import type { RelicStatKey } from '../stat-registry.js';
import {
  enhancementBranches,
  mainExclusion,
  SUBSTAT_COUNT,
  substatCombinations
} from './combination-probability.js';
import { compileUtility, type EffectiveWeights, type UtilityInput } from './exact-utility.js';
import type { CompiledProbabilityModel } from './probability-model.js';

export const PROBABILITY_ALGORITHM_VERSION = 'paired-grade-sums-v1';
const MAX_VECTORS = 12;
const MAX_QUERIES_PER_EXCLUSION = 64;

type GradeSum = { units: bigint; mass: number };
type Pair = {
  units: bigint[];
  coordinates: Float64Array;
  mass: Float64Array;
  cumulative: Float64Array;
};

function allocations(model: CompiledProbabilityModel) {
  const outcomes = new Map<string, { counts: number[]; mass: number }>();
  for (const { upgrades, probability } of enhancementBranches(model)) {
    let layer = [{ counts: Array<number>(SUBSTAT_COUNT).fill(1), mass: probability }];
    for (let roll = 0; roll < upgrades; roll++) {
      const next = new Map<string, (typeof layer)[number]>();
      for (const { counts, mass } of layer)
        for (const index of counts.keys()) {
          const raised = counts.slice();
          raised[index]++;
          const key = raised.join(',');
          const known = next.get(key);
          if (known) known.mass += mass / SUBSTAT_COUNT;
          else next.set(key, { counts: raised, mass: mass / SUBSTAT_COUNT });
        }
      layer = [...next.values()];
    }
    for (const outcome of layer) {
      const key = outcome.counts.join(',');
      const known = outcomes.get(key);
      if (known) known.mass += outcome.mass;
      else outcomes.set(key, outcome);
    }
  }
  return [...outcomes.values()];
}

function gradeSums(stepNum: number, count: number): number[] {
  let counts = [1];
  for (let roll = 0; roll < count; roll++) {
    const next = Array<number>(counts.length + stepNum).fill(0);
    for (const [sum, probability] of counts.entries())
      for (let grade = 0; grade <= stepNum; grade++)
        next[sum + grade] += probability / (stepNum + 1);
    counts = next;
  }
  return counts;
}

function pairCdf(left: Pair, right: Pair, threshold: bigint, approximate: number): number {
  function included(i: number, j: number): boolean {
    const sum = left.coordinates[i] + right.coordinates[j];
    // Nonnegative coordinates. Two conversions, one addition and a threshold
    // conversion can only change the order inside this conservative enclosure.
    const margin = 4 * Number.EPSILON * Math.max(sum, Math.abs(approximate));
    if (sum < approximate - margin) return true;
    if (sum > approximate + margin) return false;
    return left.units[i] + right.units[j] <= threshold;
  }
  const lastLeft = left.units.length - 1;
  const lastRight = right.units.length - 1;
  if (!included(0, 0)) return 0;
  if (included(lastLeft, lastRight)) return 1;
  let mass = 0;
  let j = lastRight;
  for (let i = 0; i <= lastLeft; i++) {
    while (j >= 0 && !included(i, j)) j--;
    if (j < 0) break;
    mass += left.mass[i] * right.cumulative[j];
  }
  return mass;
}

function createVector(
  model: CompiledProbabilityModel,
  utility: ReturnType<typeof compileUtility>,
  maximumCount: number,
  grades: (stepNum: number, count: number) => readonly number[]
) {
  const pairs = new Map<number, Pair>();
  const stride = model.substats.length * (maximumCount + 1);
  function rolls(index: number, count: number): GradeSum[] {
    const { base, step } = utility.terms[index];
    if (base === 0n && step === 0n) return [{ units: 0n, mass: 1 }];
    const initial = base * BigInt(count);
    return grades(model.substats[index].affix.stepNum!, count).map((mass, grade) => ({
      units: initial + step * BigInt(grade),
      mass
    }));
  }
  function pair(first: number, second: number, a: number, b: number): Pair {
    const key = (first * (maximumCount + 1) + a) * stride + second * (maximumCount + 1) + b;
    const cached = pairs.get(key);
    if (cached) return cached;
    const masses = new Map<bigint, number>();
    const right = rolls(second, b);
    for (const x of rolls(first, a))
      for (const y of right) {
        const units = x.units + y.units;
        masses.set(units, (masses.get(units) ?? 0) + x.mass * y.mass);
      }
    const units = [...masses.keys()].sort((x, y) => (x < y ? -1 : x === y ? 0 : 1));
    let total = 0;
    const cumulative = Float64Array.from(units, (key) => (total += masses.get(key)!));
    for (let i = 0; i < cumulative.length; i++) cumulative[i] /= total;
    const mass = Float64Array.from(units, (key) => masses.get(key)! / total);
    const result = { units, mass, cumulative, coordinates: Float64Array.from(units, Number) };
    pairs.set(key, result);
    return result;
  }
  return { pair, queries: new Map<number, Map<bigint, number>>() };
}

/** One engine owns an immutable compiled model and its content identity. */
export function createRelicProbabilityEngine(model: CompiledProbabilityModel) {
  const enhancement = allocations(model);
  const enhancementMass = enhancement.reduce((sum, { mass }) => sum + mass, 0);
  const maximumCount = 1 + Math.max(...enhancementBranches(model).map(({ upgrades }) => upgrades));
  const modelKey = JSON.stringify([
    PROBABILITY_ALGORITHM_VERSION,
    model.config.schemaVersion,
    model.config.modelVersion,
    model.config.initialSubstatModel,
    model.config.rollGradeModel,
    model.config.enhancementModel,
    model.substats.map(({ key, weight, affix }) => [
      key,
      weight,
      affix.baseValue,
      affix.stepValue,
      affix.stepNum
    ])
  ]);
  const vectors = new Map<string, ReturnType<typeof createVector>>();
  const combinations = new Map<number, ReturnType<typeof substatCombinations>>();
  const gradeCache = new Map<string, number[]>();
  function grades(stepNum: number, count: number): readonly number[] {
    const key = `${stepNum}:${count}`;
    const cached = gradeCache.get(key);
    if (cached) return cached;
    const result = gradeSums(stepNum, count);
    gradeCache.set(key, result);
    return result;
  }
  return {
    forWeights(weights: EffectiveWeights) {
      const utility = compileUtility(model, weights);
      const key = `${modelKey}:${utility.weightKey}`;
      return {
        percentile(slot: RelicSlot, main: RelicStatKey, observed: readonly UtilityInput[]): number {
          const excluded = mainExclusion(model, slot, main);
          const threshold = utility.threshold(observed);
          if (threshold < 0n) return 0;
          let vector = vectors.get(key);
          if (vector) vectors.delete(key);
          else vector = createVector(model, utility, maximumCount, grades);
          vectors.set(key, vector);
          if (vectors.size > MAX_VECTORS) vectors.delete(vectors.keys().next().value!);
          let byThreshold = vector.queries.get(excluded);
          if (!byThreshold) {
            byThreshold = new Map();
            vector.queries.set(excluded, byThreshold);
          }
          const cached = byThreshold.get(threshold);
          if (cached !== undefined) return cached;
          let subsets = combinations.get(excluded);
          if (!subsets) {
            subsets = substatCombinations(model, excluded);
            combinations.set(excluded, subsets);
          }
          const approximate = Number(threshold);
          let cumulative = 0;
          let total = 0;
          for (const {
            indices: [a, b, c, d],
            probability
          } of subsets) {
            let conditional = 0;
            for (const { counts, mass } of enhancement) {
              const left = vector.pair(a, b, counts[0], counts[1]);
              const right = vector.pair(c, d, counts[2], counts[3]);
              conditional += mass * pairCdf(left, right, threshold, approximate);
            }
            cumulative += probability * (conditional / enhancementMass);
            total += probability;
          }
          const result = Math.min(1, Math.max(0, cumulative / total));
          if (byThreshold.size >= MAX_QUERIES_PER_EXCLUSION)
            byThreshold.delete(byThreshold.keys().next().value!);
          byThreshold.set(threshold, result);
          return result;
        }
      };
    }
  };
}
