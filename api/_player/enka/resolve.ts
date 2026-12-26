import playerRuntimeJson from '../../../src/lib/generated/runtime/player.json' with { type: 'json' };
import type {
  CanonicalPlayerProfile,
  EnkaPlayerPipelineResult,
  PlayerFetchMetadata
} from '../../../src/lib/player/canonical.js';
import {
  assertPlayerRuntimeData,
  type PlayerRuntimeData
} from '../../../src/lib/player/runtime-data.js';
import {
  presentCanonicalPlayerProfile,
  synthesizePlayerProfile
} from '../../../src/lib/player/stat-synthesis.js';
import type {
  PlayerCharacterScorer,
  PlayerScoringResult
} from '../../../src/lib/server/relic-score/build-scorer.js';
import { normalizeRatingV2Build } from '../../../src/lib/relic-score/v2/normalize.js';
import { presentRatingV2 } from '../../../src/lib/relic-score/v2/presentation.js';
import { resolvePlayerRelics } from '../../../src/lib/player/relic-affixes.js';
import type { PlayerTraceBonuses } from '../../../src/lib/player/trace-level.js';

const bundledRuntime: unknown = playerRuntimeJson;
assertPlayerRuntimeData(bundledRuntime);
export const playerRuntimeData: PlayerRuntimeData = bundledRuntime;

export function resolvePlayerProfile(
  profile: CanonicalPlayerProfile,
  runtime: PlayerRuntimeData,
  metadata: PlayerFetchMetadata | undefined,
  scoreCharacter: PlayerCharacterScorer,
  traceBonuses?: PlayerTraceBonuses
): EnkaPlayerPipelineResult {
  const scoringFailures: EnkaPlayerPipelineResult['scoringFailures'] = [];
  const relics = profile.characters.map((build) => resolvePlayerRelics(build.relics, runtime));
  const scored = new Map(
    profile.characters.map((build, index) => {
      let result: PlayerScoringResult;
      try {
        result = scoreCharacter(build, runtime, relics[index]);
        if (result.diagnostic)
          scoringFailures.push({ buildId: build.buildId, diagnostic: result.diagnostic });
      } catch {
        const normalized = normalizeRatingV2Build(build, runtime, relics[index]);
        const input = normalized.status === 'valid' ? normalized.input : normalized.partialInput;
        result = {
          normalized,
          score: presentRatingV2(normalized, {
            build: { status: 'unavailable', reason: 'piece-unavailable' },
            pieces: input.relics.map(() => ({ status: 'unavailable', reason: 'piece-unavailable' }))
          })
        };
        scoringFailures.push({ buildId: build.buildId, diagnostic: 'SCORING_FAILED' });
      }
      return [build.buildId, result] as const;
    })
  );
  const canonical = synthesizePlayerProfile(profile, runtime, relics);
  const presentation = presentCanonicalPlayerProfile(canonical, runtime, relics, traceBonuses);
  return {
    canonical,
    normalizedBuilds: profile.characters.map((build) => scored.get(build.buildId)!.normalized),
    presentation: {
      ...presentation,
      characters: presentation.characters.map((character) => ({
        ...character,
        relicScore: scored.get(character.buildId)!.score
      }))
    },
    scoringFailures,
    ...(metadata === undefined ? {} : { metadata })
  };
}
