import type { RelicScoreReferenceData } from '../src/lib/relic-score/reference.js';
import type { RatingV2Profile } from '../src/lib/relic-score/v2/profile.js';

export interface PackedPlayerData {
  pointsPerRow: number;
  rowCount: number;
  rowByDistribution: Record<string, number>;
  profileById: Record<string, RatingV2Profile>;
  reference: RelicScoreReferenceData;
}
