import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import benchmarkJson from '../../data/relic-score/v2/farming-benchmarks.json' with { type: 'json' };
import runtime from '../../src/lib/generated/runtime/player.json' with { type: 'json' };
import profilesJson from '../../src/lib/generated/runtime/relic-rating-v2.json' with { type: 'json' };
import { assertPlayerRuntimeData } from '../../src/lib/player/runtime-data.js';
import { compilePlayerTraceBonuses } from '../../src/lib/player/trace-level.js';
import { buildRelicScoreReferenceData } from '../../src/lib/relic-score/reference.js';
import {
  RATING_V2_BENCHMARK_CONFIG,
  type RatingV2Benchmark
} from '../../src/lib/relic-score/v2/benchmark.js';
import type { RatingV2Profiles } from '../../src/lib/relic-score/v2/profile.js';
import { getProductionRatingV2Scorer } from '../../src/lib/server/relic-score/benchmark-loader.js';
import type { PackedPlayerData } from '../../workers/player-data.js';
import { readBuildManifest } from './formal-preparation.js';
import { siteRoot } from './prepare.js';

assertPlayerRuntimeData(runtime);
const manifest = await readBuildManifest();
const runtimeBytes = await readFile(path.join(siteRoot, 'src/lib/generated/runtime/player.json'));
const runtimeMetadata = manifest.artifacts['runtime/player.json'];
if (
  runtimeMetadata?.schemaVersion !== runtime.schemaVersion ||
  runtimeBytes.length !== runtimeMetadata.bytes ||
  createHash('sha256').update(runtimeBytes).digest('hex') !== runtimeMetadata.sha256
)
  throw new Error('Cloudflare Player runtime differs from the formal manifest');

// The same production loader checks benchmark and audit hashes, profile identity, coverage,
// distribution identities and quantiles before any reduced representation is written.
getProductionRatingV2Scorer(runtime);
const benchmark = benchmarkJson as unknown as RatingV2Benchmark;
const profiles = profilesJson as unknown as RatingV2Profiles;
const pointsPerRow = RATING_V2_BENCHMARK_CONFIG.quantilePoints;
const bytesPerRow = pointsPerRow * Float64Array.BYTES_PER_ELEMENT;
const rows: Buffer[] = [];
const rowIndices = new Map<string, number>();
const rowByDistribution: PackedPlayerData['rowByDistribution'] = {};

for (const [id, slots] of Object.entries(benchmark.distributions)) {
  for (const [slot, mains] of Object.entries(slots)) {
    for (const [main, distribution] of Object.entries(mains)) {
      const row = Buffer.alloc(bytesPerRow);
      distribution.quantiles.forEach((value, i) => row.writeDoubleLE(value, i * 8));
      const key = row.toString('base64');
      let index = rowIndices.get(key);
      if (index === undefined) {
        index = rows.length;
        rowIndices.set(key, index);
        rows.push(row);
      }
      rowByDistribution[`${id}:${slot}:${main}`] = index;
    }
  }
}

const binary = Buffer.concat(rows);
for (const [id, slots] of Object.entries(benchmark.distributions)) {
  for (const [slot, mains] of Object.entries(slots)) {
    for (const [main, distribution] of Object.entries(mains)) {
      const key = `${id}:${slot}:${main}`;
      const offset = rowByDistribution[key] * bytesPerRow;
      if (
        !distribution.quantiles.every((value, i) =>
          Object.is(value, binary.readDoubleLE(offset + i * 8))
        )
      )
        throw new Error(`Cloudflare Player distribution round-trip failed: ${key}`);
    }
  }
}

const index: PackedPlayerData = {
  pointsPerRow,
  rowCount: rows.length,
  rowByDistribution,
  profileById: Object.fromEntries(
    profiles.profiles.map((profile) => [profile.characterId, profile])
  ),
  reference: buildRelicScoreReferenceData(runtime),
  traceBonuses: compilePlayerTraceBonuses(runtime)
};
const out = path.join(siteRoot, '.wrangler/player-data');
await mkdir(out, { recursive: true });
await writeFile(path.join(out, 'quantiles.bin'), binary);
await writeFile(path.join(out, 'index.json'), JSON.stringify(index));
console.log(
  `[cloudflare:player-data] distributions=${Object.keys(rowByDistribution).length} rows=${rows.length} binary_bytes=${binary.length}`
);
