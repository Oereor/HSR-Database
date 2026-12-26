import runtime from '../../../src/lib/generated/runtime/player.json';
import profiles from '../../../src/lib/generated/runtime/relic-rating-v2.json';
import config from '../../../data/relic-score/probability-model.json';
import { buildPlayerRatingData } from '../../../scripts/data/player-reference.js';
import { createPlayerComputer } from '../../../src/lib/player/compute.js';
import { adaptEnkaProfile } from '../../../src/lib/player/enka/adapter.js';
import { decodeEnkaResponse } from '../../../src/lib/player/enka/decode.js';
import type { PlayerRuntimeData } from '../../../src/lib/player/runtime-data.js';
import type { ProbabilityModelConfig } from '../../../src/lib/relic-score/farming/probability-model.js';
import type { RatingV2Profiles } from '../../../src/lib/relic-score/v2/profile.js';
import { normalizeRatingV2Build } from '../../../src/lib/relic-score/v2/normalize.js';
import {
  presentCanonicalPlayerProfile,
  synthesizePlayerProfile
} from '../../../src/lib/player/stat-synthesis.js';

export const playerRuntimeData = runtime as PlayerRuntimeData;
export const playerRatings = buildPlayerRatingData(
  config as ProbabilityModelConfig,
  profiles as RatingV2Profiles
);

export function buildEnkaPlayerProfile(value: unknown, reference = playerRuntimeData) {
  const profile = adaptEnkaProfile(decodeEnkaResponse(value));
  const canonical = synthesizePlayerProfile(profile, reference);
  return {
    canonical,
    presentation: presentCanonicalPlayerProfile(canonical, reference),
    normalizedBuilds: profile.characters.map((build) => normalizeRatingV2Build(build, reference))
  };
}

export const computeFixture = createPlayerComputer(playerRuntimeData, playerRatings);
