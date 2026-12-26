import { createHash } from 'node:crypto';
import probability from '../../data/relic-score/probability-model.json' with { type: 'json' };
import type {
  PlayerRatingsData,
  PlayerReferenceUrls
} from '../../src/lib/player/compute-resources.js';
import type { PlayerRuntimeData } from '../../src/lib/player/runtime-data.js';
import { compileProbabilityModel } from '../../src/lib/relic-score/farming/probability-model.js';
import type { RatingV2Profiles } from '../../src/lib/relic-score/v2/profile.js';

export const PLAYER_REFERENCE_URLS_ARTIFACT = 'runtime/player-reference-urls.json';
export const PLAYER_PROBABILITY_DIGEST = createHash('sha256')
  .update(JSON.stringify(probability))
  .digest('hex');

function namedArtifact(name: string, value: unknown) {
  const digest = createHash('sha256')
    .update(JSON.stringify(value) + '\n')
    .digest('hex');
  return { file: `player/${name}-${digest}.json`, value };
}

export function buildPlayerReferences(runtime: PlayerRuntimeData, ratings: RatingV2Profiles) {
  const model = compileProbabilityModel(probability, runtime).config;
  const profiles = Object.fromEntries(
    ratings.profiles.map((profile) => [
      profile.characterId,
      {
        characterId: profile.characterId,
        status: profile.status,
        anomalies: [],
        slots: profile.slots,
        recommendation: profile.recommendation,
        effectiveSubWeights: profile.effectiveSubWeights,
        mainWeights: profile.mainWeights,
        subWeights: {
          HPDelta: profile.subWeights.HPDelta,
          AttackDelta: profile.subWeights.AttackDelta,
          DefenceDelta: profile.subWeights.DefenceDelta
        }
      }
    ])
  );
  const data: PlayerRatingsData = { schemaVersion: 1, model, profiles };
  const runtimeAsset = namedArtifact('runtime', runtime);
  const ratingsAsset = namedArtifact('ratings', data);
  const urls: PlayerReferenceUrls = {
    schemaVersion: 1,
    runtime: `/generated/${runtimeAsset.file}`,
    ratings: `/generated/${ratingsAsset.file}`
  };
  return { urls, assets: [runtimeAsset, ratingsAsset] };
}
