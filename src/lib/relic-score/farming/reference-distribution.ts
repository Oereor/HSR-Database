import type { RelicSlot } from '../../domain/types.js';
import type { RelicStatKey } from '../stat-registry.js';
import {
  enhancementBranches,
  mainExclusion,
  SUBSTAT_COUNT,
  substatCombinations
} from './combination-probability.js';
import {
  compileUtility,
  floorOnLattice,
  type EffectiveWeights,
  type Fraction
} from './exact-utility.js';
import type { CompiledProbabilityModel } from './probability-model.js';

type Masses = Map<bigint, number>;

function deposit(target: Masses, utility: bigint, mass: number): void {
  target.set(utility, (target.get(utility) ?? 0) + mass);
}

function convolve(a: Masses, b: Masses): Masses {
  const result: Masses = new Map();
  for (const [x, px] of a) for (const [y, py] of b) deposit(result, x + y, px * py);
  return result;
}

export function compareUnits(a: bigint, b: bigint): number {
  return a < b ? -1 : a === b ? 0 : 1;
}

/** Materialized PMF for mathematical validation. Production queries can keep it factored. */
export function referenceDistribution(
  model: CompiledProbabilityModel,
  weights: EffectiveWeights,
  slot: RelicSlot,
  main: RelicStatKey
) {
  const excluded = mainExclusion(model, slot, main);
  const utility = compileUtility(model, weights);
  const grades = model.substats.map(({ affix }, index) => {
    const masses: Masses = new Map();
    const { base, step } = utility.terms[index];
    for (let grade = 0; grade <= affix.stepNum!; grade++)
      deposit(masses, base + BigInt(grade) * step, 1 / (affix.stepNum! + 1));
    return masses;
  });
  const branches = enhancementBranches(model);
  const mixed: Masses = new Map();
  for (const { indices, probability } of substatCombinations(model, excluded)) {
    let selected: Masses = new Map([[0n, 1]]);
    const upgrade: Masses = new Map();
    for (const index of indices) {
      selected = convolve(selected, grades[index]);
      for (const [value, mass] of grades[index]) deposit(upgrade, value, mass / SUBSTAT_COUNT);
    }
    let rolls = 0;
    for (const branch of branches) {
      while (rolls < branch.upgrades) {
        selected = convolve(selected, upgrade);
        rolls++;
      }
      for (const [value, mass] of selected)
        deposit(mixed, value, mass * probability * branch.probability);
    }
  }
  let total = 0;
  const rows = Array.from(mixed)
    .sort(([a], [b]) => compareUnits(a, b))
    .map(([value, mass]) => ({ value, mass, cumulative: (total += mass) }));
  if (!rows.length || Math.abs(total - 1) > 1e-8) throw new Error('Probability mass mismatch');
  return {
    denominator: utility.denominator,
    total,
    rows,
    cdf(query: Fraction): number {
      const value = floorOnLattice(query, utility.denominator);
      let lo = 0;
      let hi = rows.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (rows[mid].value <= value) lo = mid + 1;
        else hi = mid;
      }
      return lo === 0 ? 0 : lo === rows.length ? 1 : rows[lo - 1].cumulative / total;
    }
  };
}
