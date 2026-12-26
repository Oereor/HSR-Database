import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { adaptEnkaProfile } from '../../src/lib/player/enka/adapter.js';
import { decodeEnkaResponse } from '../../src/lib/player/enka/decode.js';
import type { CanonicalPlayerCharacterBuild } from '../../src/lib/player/canonical.js';
import { resolvePlayerRelics } from '../../src/lib/player/relic-affixes.js';
import { createRelicProbabilityEngine } from '../../src/lib/relic-score/farming/distribution.js';
import {
  profileEffectiveWeights,
  type EffectiveWeights
} from '../../src/lib/relic-score/farming/exact-utility.js';
import { relicSlotFromNumber } from '../../src/lib/relic-score/reference.js';
import { isRelicStatKey } from '../../src/lib/relic-score/stat-registry.js';
import type { RatingV2Profiles } from '../../src/lib/relic-score/v2/profile.js';
import { loadFarmingInputs } from './farming-inputs.js';

const start = performance.now();
const [{ runtime, model }, profiles, enka] = await Promise.all([
  loadFarmingInputs(),
  readFile('src/lib/generated/runtime/relic-rating-v2.json', 'utf8').then(
    (text) => JSON.parse(text) as RatingV2Profiles
  ),
  readFile('tests/fixtures/enka/compatibility-control-b.sanitized.json', 'utf8').then((text) =>
    adaptEnkaProfile(decodeEnkaResponse(JSON.parse(text)))
  )
]);
console.log(JSON.stringify({ inputsMs: performance.now() - start, node: process.version }));
const profileById = new Map(profiles.profiles.map((profile) => [profile.characterId, profile]));
const buildQueries = (character: CanonicalPlayerCharacterBuild, weights: EffectiveWeights) => ({
  weights,
  pieces: resolvePlayerRelics(character.relics, runtime).flatMap(({ main, subAffixes, source }) => {
    const slot = relicSlotFromNumber(source.type);
    if (!slot || !main || !isRelicStatKey(main.affix.propertyType)) return [];
    return [
      {
        slot,
        main: main.affix.propertyType,
        subs: subAffixes.flatMap(({ affix, source, value }) =>
          affix && isRelicStatKey(affix.propertyType)
            ? [
                {
                  key: affix.propertyType,
                  value,
                  rolls: { affix, count: source.cnt, step: source.step ?? 0 }
                }
              ]
            : []
        )
      }
    ];
  })
});
const run = (
  engine: ReturnType<typeof createRelicProbabilityEngine>,
  queries: ReturnType<typeof buildQueries>[]
) =>
  queries.reduce((sum, { weights, pieces }) => {
    const distribution = engine.forWeights(weights);
    return pieces.reduce(
      (subtotal, { slot, main, subs }) => subtotal + distribution.percentile(slot, main, subs),
      sum
    );
  }, 0);
const scenarios = {
  sparse: [buildQueries(enka.characters[0], { SpeedDelta: 1, CriticalChanceBase: 0.7 })],
  equal: [
    buildQueries(enka.characters[0], Object.fromEntries(model.substats.map(({ key }) => [key, 1])))
  ],
  dense: [
    buildQueries(
      enka.characters[0],
      Object.fromEntries(model.substats.map(({ key }, index) => [key, (index + 1) / 12]))
    )
  ],
  eight: enka.characters.map((build) =>
    buildQueries(build, profileEffectiveWeights(profileById.get(build.avatarId)!))
  )
};
function summary(series: number[]) {
  const sorted = series.slice().sort((a, b) => a - b);
  const quantile = (p: number) => Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(3));
  return { median: quantile(0.5), p95: quantile(0.95) };
}
for (const [scenario, queries] of Object.entries(scenarios)) {
  const cold: number[] = [];
  const warm: number[] = [];
  const memory: number[] = [];
  let checksum = 0;
  for (let iteration = 0; iteration < 7; iteration++) {
    globalThis.gc?.();
    const initial = process.memoryUsage();
    const start = performance.now();
    const engine = createRelicProbabilityEngine(model);
    checksum = run(engine, queries);
    cold.push(performance.now() - start);
    const allocated = process.memoryUsage();
    memory.push(
      (allocated.heapUsed - initial.heapUsed + allocated.arrayBuffers - initial.arrayBuffers) /
        2 ** 20
    );
    const repeat = performance.now();
    run(engine, queries);
    warm.push(performance.now() - repeat);
  }
  console.log(
    JSON.stringify({
      scenario,
      coldMs: summary(cold),
      warmMs: summary(warm),
      sampledMiB: Math.max(...memory),
      checksum
    })
  );
}
