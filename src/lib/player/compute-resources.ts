import type { ProbabilityModelConfig } from '../relic-score/farming/probability-model.js';
import type { RatingV2ScoringProfile } from '../relic-score/v2/score.js';

export interface PlayerReferenceUrls {
  schemaVersion: 1;
  runtime: string;
  ratings: string;
}

export interface PlayerRatingsData {
  schemaVersion: 1;
  model: ProbabilityModelConfig;
  profiles: Record<string, RatingV2ScoringProfile>;
}
