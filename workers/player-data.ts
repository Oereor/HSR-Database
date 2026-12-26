import type { RelicScoreReferenceData } from '../src/lib/relic-score/reference.js';
import type { RatingV2Profile } from '../src/lib/relic-score/v2/profile.js';
import type { PlayerTraceBonuses } from '../src/lib/player/trace-level.js';

export interface PackedPlayerData {
  pointsPerRow: number;
  rowCount: number;
  rowByDistribution: Record<string, number>;
  profileById: Record<string, RatingV2Profile>;
  reference: RelicScoreReferenceData;
  traceBonuses: PlayerTraceBonuses;
}
