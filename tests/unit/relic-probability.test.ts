import { describe, expect, it } from 'vitest';
import config from '../../data/relic-score/probability-model.json';
import runtime from '../../src/lib/generated/runtime/player.json';
import { createRelicProbabilityEngine } from '../../src/lib/relic-score/farming/distribution.js';
import { generateNaturalRelic } from '../../src/lib/relic-score/farming/generate-natural-relic.js';
import { createSeededRng } from '../../src/lib/relic-score/farming/prng.js';
import {
  mainExclusion,
  substatCombinations
} from '../../src/lib/relic-score/farming/combination-probability.js';
import {
  compileUtility,
  decimal,
  fraction,
  profileEffectiveWeights
} from '../../src/lib/relic-score/farming/exact-utility.js';
import { compileProbabilityModel } from '../../src/lib/relic-score/farming/probability-model.js';
import { referenceDistribution } from '../../src/lib/relic-score/farming/reference-distribution.js';
import type { PlayerRuntimeData } from '../../src/lib/player/runtime-data.js';
import type { RelicStatKey } from '../../src/lib/relic-score/stat-registry.js';

const model = compileProbabilityModel(config, runtime as PlayerRuntimeData);

describe('natural relic probability', () => {
  it('matches the materialized CDF at exact observed atoms for several exclusions', () => {
    const engine = createRelicProbabilityEngine(model);
    const rng = createSeededRng(91);
    const weights = { CriticalChanceBase: 0.7, SpeedDelta: 0.7, HPDelta: 1 };
    const actual = engine.forWeights(weights);
    const utility = compileUtility(model, weights);
    let largestError = 0;
    for (const main of ['HealRatioBase', 'CriticalChanceBase', 'HPAddedRatio'] as const) {
      const expected = referenceDistribution(model, weights, 'BODY', main);
      for (let sample = 0; sample < 18; sample++) {
        const relic = generateNaturalRelic('BODY', model, rng, main);
        const observed = relic.substats.map((sub) => ({
          key: sub.key,
          value: sub.value,
          rolls: {
            affix: model.subByKey[sub.key]!.affix,
            count: sub.occurrenceCount,
            step: sub.cumulativeStep
          }
        }));
        const p = expected.cdf(fraction(utility.threshold(observed), utility.denominator));
        largestError = Math.max(
          largestError,
          Math.abs(p - actual.percentile('BODY', main, observed))
        );
      }
    }
    expect(largestError).toBeLessThan(2e-12);
    expect(engine.forWeights({}).percentile('BODY', 'HealRatioBase', [])).toBe(1);
  });

  it('agrees with independent ordered selection for every legal exclusion', () => {
    for (const excluded of [-1, ...model.substats.keys()]) {
      const pool = model.substats
        .map(({ weight }, i) => ({ weight, i }))
        .filter(({ i }) => i !== excluded);
      const expected = new Map<string, number>();
      function visit(remaining: typeof pool, selected: number[], p: number): void {
        if (selected.length === 4) {
          const key = selected
            .slice()
            .sort((a, b) => a - b)
            .join(',');
          expected.set(key, (expected.get(key) ?? 0) + p);
          return;
        }
        const total = remaining.reduce((sum, { weight }) => sum + weight, 0);
        for (const { i, weight } of remaining)
          visit(
            remaining.filter((item) => item.i !== i),
            [...selected, i],
            (p * weight) / total
          );
      }
      visit(pool, [], 1);
      const combinations = substatCombinations(model, excluded);
      expect(combinations).toHaveLength(expected.size);
      for (const { indices, probability } of combinations)
        expect(probability).toBeCloseTo(expected.get(indices.join(','))!, 14);
      expect(combinations.reduce((sum, row) => sum + row.probability, 0)).toBeCloseTo(1, 14);
    }
    expect(mainExclusion(model, 'BODY', 'HealRatioBase')).toBe(-1);
    expect(() => mainExclusion(model, 'HAND', 'SpeedDelta')).toThrow();
  });

  it('matches an exact tier outcome enumeration including CDF jumps', () => {
    const substats = model.substats.slice(0, 4).map((entry) => ({
      ...entry,
      affix: { ...entry.affix, baseValue: 8, stepValue: 1, stepNum: 1 },
      highRoll: 9
    }));
    const miniature = { ...model, substats };
    const weights = Object.fromEntries(substats.map(({ key }) => [key, 1]));
    const result = referenceDistribution(miniature, weights, 'BODY', 'HealRatioBase');
    const mass = new Map<bigint, bigint>();
    // The two branches have common denominator 5 * 512. Each bit chooses one grade.
    for (const [rolls, scaledBranch] of [
      [8, 8n],
      [9, 1n]
    ] as const)
      for (let outcome = 0; outcome < 2 ** rolls; outcome++) {
        const ones = outcome.toString(2).replaceAll('0', '').length;
        const key = BigInt(rolls * 8 + ones);
        mass.set(key, (mass.get(key) ?? 0n) + scaledBranch);
      }
    expect(result.denominator).toBe(9n);
    expect(result.rows).toHaveLength(mass.size);
    let cumulative = 0n;
    for (const row of result.rows) {
      const count = mass.get(row.value)!;
      expect(row.mass).toBeCloseTo(Number(count) / 2560, 14);
      expect(result.cdf(fraction(row.value * 2n - 1n, 18n))).toBeCloseTo(
        Number(cumulative) / 2560,
        14
      );
      cumulative += count;
      expect(result.cdf(fraction(row.value, 9n))).toBeCloseTo(Number(cumulative) / 2560, 14);
    }
    expect(cumulative).toBe(2560n);
  });

  it('resolves zero-mass boundaries and uses exact observed affix arithmetic', () => {
    const allZero = referenceDistribution(model, {}, 'BODY', 'AttackAddedRatio');
    expect(allZero.rows).toHaveLength(1);
    expect(allZero.cdf(decimal(-Number.MIN_VALUE))).toBe(0);
    expect(allZero.cdf(decimal(0))).toBe(1);

    const key = 'HPDelta' satisfies RelicStatKey;
    const entry = model.subByKey[key]!;
    const weights = profileEffectiveWeights({
      effectiveSubWeights: { [key]: 0.3 * (4 / 9) },
      subWeights: { [key]: { state: 'present', preference: 0.3, weight: 0.3 * (4 / 9) } }
    });
    const utility = compileUtility(model, weights);
    const term = utility.terms[model.substats.indexOf(entry)];
    expect(utility.weightKey.split(',')[model.substats.indexOf(entry)]).toBe('2/15');
    expect(
      utility.threshold([{ key, value: 0, rolls: { affix: entry.affix, count: 2, step: 3 } }])
    ).toBe(2n * term.base + 3n * term.step);
  });
});
