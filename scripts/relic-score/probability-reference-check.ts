import assert from 'node:assert/strict';
import { compileUtility, fraction } from '../../src/lib/relic-score/farming/exact-utility.js';
import { generateNaturalRelic } from '../../src/lib/relic-score/farming/generate-natural-relic.js';
import { createSeededRng } from '../../src/lib/relic-score/farming/prng.js';
import { referenceDistribution } from '../../src/lib/relic-score/farming/reference-distribution.js';
import { loadFarmingInputs } from './farming-inputs.js';

const { model } = await loadFarmingInputs();
const cases = [
  {
    main: 'CriticalDamageBase',
    weights: { CriticalChanceBase: 1, CriticalDamageBase: 1, SpeedDelta: 0.7 }
  },
  { main: 'HealRatioBase', weights: { HPDelta: 0.3, HPAddedRatio: 1, SpeedDelta: 0.7 } }
] as const;
const samples = 1_000_000;
for (const [index, { main, weights }] of cases.entries()) {
  const pmf = referenceDistribution(model, weights, 'BODY', main);
  const utility = compileUtility(model, weights);
  const rng = createSeededRng(0x534852 + index);
  const observed = new Map<bigint, number>();
  for (let i = 0; i < samples; i++) {
    const relic = generateNaturalRelic('BODY', model, rng, main);
    let units = 0n;
    for (const sub of relic.substats) {
      if (!(sub.key in weights)) continue;
      const term = utility.terms[model.substats.indexOf(model.subByKey[sub.key]!)];
      units += term.base * BigInt(sub.occurrenceCount) + term.step * BigInt(sub.cumulativeStep);
    }
    observed.set(units, (observed.get(units) ?? 0) + 1);
  }
  assert.ok([...observed.keys()].every((key) => pmf.rows.some(({ value }) => value === key)));
  let cumulative = 0;
  let maxError = 0;
  const tails = [];
  for (const [i, { value }] of pmf.rows.entries()) {
    cumulative += observed.get(value) ?? 0;
    const expected = pmf.cdf(fraction(value, pmf.denominator));
    const empirical = cumulative / samples;
    maxError = Math.max(maxError, Math.abs(empirical - expected));
    if (
      [0.95, 0.99, 0.999].some(
        (cutoff) =>
          expected >= cutoff && (i === 0 || pmf.rows[i - 1].cumulative / pmf.total < cutoff)
      )
    )
      tails.push({ expectedTail: 1 - expected, observedTail: 1 - empirical });
  }
  const dkwBound = Math.sqrt(Math.log((2 * cases.length) / 0.001) / (2 * samples));
  assert.ok(maxError <= dkwBound);
  console.log(
    JSON.stringify({ main, samples, support: pmf.rows.length, maxError, dkwBound, tails })
  );
}
