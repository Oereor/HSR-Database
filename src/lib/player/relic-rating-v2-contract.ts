import type { RelicSlot } from '../domain/types.js';
import type { RatingV2Piece, RatingV2Reason, RatingV2Build } from '../relic-score/v2/score.js';

export const PLAYER_RELIC_ALGORITHM_VERSION = 3 as const;
type AlgorithmVersion = typeof PLAYER_RELIC_ALGORITHM_VERSION;

export type PlayerRelicPieceScoreV2 =
  | ({ status: 'available'; algorithmVersion: AlgorithmVersion } & Omit<RatingV2Piece, 'slot'>)
  | { status: 'unavailable'; reason: RatingV2Reason };
export type PlayerRelicBuildScoreV2 =
  | ({ status: 'available'; algorithmVersion: AlgorithmVersion; setIntegrity: number } & Omit<
      RatingV2Build,
      'setIntegrity'
    >)
  | { status: 'unavailable'; reason: RatingV2Reason };
/** Presentation version 3 and scoring algorithm 3 are separate contracts. */
export interface PlayerRelicScorePresentationV2 {
  version: 3;
  algorithmVersion: AlgorithmVersion;
  build: PlayerRelicBuildScoreV2;
  pieces: Partial<Record<RelicSlot, PlayerRelicPieceScoreV2>>;
}
