import { createHash } from 'node:crypto';
import type { ProbabilityModelConfig } from '../../src/lib/relic-score/farming/probability-model.js';
function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, item]) => [key, stableValue(item)])
    );
  return value;
}

export function stableJson(value: unknown): string {
  return JSON.stringify(stableValue(value));
}

export function stableJsonSha256(value: unknown): string {
  return createHash('sha256').update(stableJson(value)).digest('hex');
}

/** Provenance text is validated by the model compiler but does not affect sampling. */
export function probabilityModelDigest(config: ProbabilityModelConfig): string {
  return stableJsonSha256({
    schemaVersion: config.schemaVersion,
    modelVersion: config.modelVersion,
    mainStatProbabilities: config.mainStatProbabilities,
    substatSelectionWeights: config.substatSelectionWeights,
    initialSubstatModel: config.initialSubstatModel,
    rollGradeModel: config.rollGradeModel,
    enhancementModel: config.enhancementModel
  });
}
