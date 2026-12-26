import type { CanonicalPlayerCharacterBuild } from '../../player/canonical.js';
import type { ResolvedPlayerRelic } from '../../player/relic-affixes.js';
import type { PlayerRuntimeData } from '../../player/runtime-data.js';
import type { PlayerRelicScorePresentationV2 } from '../../player/relic-rating-v2-contract.js';
import {
  normalizeRatingV2Build,
  type RatingV2Normalization
} from '../../relic-score/v2/normalize.js';
import { presentRatingV2 } from '../../relic-score/v2/presentation.js';
import {
  scoreNormalizedPlayerBuild,
  type PackedRatingV2Sources,
  type RatingV2Sources
} from '../../relic-score/v2/legacy-score.js';

export interface PlayerScoringResult {
  normalized: RatingV2Normalization;
  score: PlayerRelicScorePresentationV2;
  diagnostic?: string;
}

export type PlayerCharacterScorer = (
  build: CanonicalPlayerCharacterBuild,
  runtime: PlayerRuntimeData,
  relics?: ResolvedPlayerRelic[]
) => PlayerScoringResult;

export function scorePlayerRatingV2Build(
  build: CanonicalPlayerCharacterBuild,
  runtime: PlayerRuntimeData,
  sources: RatingV2Sources | PackedRatingV2Sources,
  relics?: ResolvedPlayerRelic[]
): PlayerScoringResult {
  const normalized = normalizeRatingV2Build(build, runtime, relics);
  const input = normalized.status === 'valid' ? normalized.input : normalized.partialInput;
  return {
    normalized,
    score: presentRatingV2(normalized, scoreNormalizedPlayerBuild(input, sources))
  };
}
