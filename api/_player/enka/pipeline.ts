import type {
  CanonicalPlayerProfile,
  EnkaPlayerPipelineResult,
  PlayerFetchMetadata
} from '../../../src/lib/player/canonical.js';
import type { PlayerRuntimeData } from '../../../src/lib/player/runtime-data.js';
import { scorePlayerCharacterBuild } from '../../../src/lib/server/relic-score/player.js';
import type { PlayerCharacterScorer } from '../../../src/lib/server/relic-score/build-scorer.js';
import { adaptEnkaProfile } from './adapter.js';
import { decodeEnkaResponse } from './decode.js';
import { playerRuntimeData, resolvePlayerProfile } from './resolve.js';

export { playerRuntimeData };

export function buildEnkaPlayerProfile(
  value: unknown,
  runtime: PlayerRuntimeData = playerRuntimeData,
  metadata?: PlayerFetchMetadata
): EnkaPlayerPipelineResult {
  return resolveCanonicalPlayerProfile(
    adaptEnkaProfile(decodeEnkaResponse(value)),
    runtime,
    metadata
  );
}

export function resolveCanonicalPlayerProfile(
  profile: CanonicalPlayerProfile,
  runtime: PlayerRuntimeData = playerRuntimeData,
  metadata?: PlayerFetchMetadata,
  scoreCharacter: PlayerCharacterScorer = scorePlayerCharacterBuild
): EnkaPlayerPipelineResult {
  return resolvePlayerProfile(profile, runtime, metadata, scoreCharacter);
}
