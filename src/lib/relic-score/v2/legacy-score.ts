import type { RelicSlot } from '../../domain/types.js';
import type { RelicStatKey } from '../stat-registry.js';
import type { RelicScoreReferenceData } from '../reference.js';
import type { NormalizedRelicPiece } from '../types.js';
import { lookupDenseCdf } from '../benchmark/cdf.js';
import type { RatingV2Profile } from './profile.js';
import type { NormalizedPlayerBuildInput, RatingV2BuildInput } from './normalize.js';
import * as score from './score.js';
import {
  ratingV2SubDigest,
  validateRatingV2Benchmark,
  type RatingV2Benchmark,
  type RatingV2ExpectedBenchmark
} from './benchmark.js';

interface RatingV2BenchmarkSource {
  benchmark?: RatingV2Benchmark;
  expected: RatingV2ExpectedBenchmark;
  sourceCommit: string;
  /** Set only by the server/maintenance caller after complete artifact validation. */
  benchmarkValidated?: true;
}

interface RatingV2SourceProfile {
  profile?: RatingV2Profile;
  reference: RelicScoreReferenceData;
}
export interface RatingV2Sources extends RatingV2SourceProfile, RatingV2BenchmarkSource {}
export interface PackedRatingV2Sources extends RatingV2SourceProfile {
  validatedQuantiles: (slot: RelicSlot, main: RelicStatKey) => ArrayLike<number> | undefined;
}
function quantilesFor(
  sources: RatingV2Sources | PackedRatingV2Sources,
  profile: RatingV2Profile,
  slot: RelicSlot,
  main: RelicStatKey
): ArrayLike<number> | undefined {
  if ('validatedQuantiles' in sources) return sources.validatedQuantiles(slot, main);
  const { benchmark, expected, sourceCommit } = sources;
  if (!benchmark) return undefined;
  try {
    if (!sources.benchmarkValidated) validateRatingV2Benchmark(benchmark, expected, sourceCommit);
  } catch {
    return undefined;
  }
  const id = profile.characterId;
  const distribution = benchmark.distributions[id]?.[slot]?.[main];
  if (
    distribution &&
    benchmark.metadata.samplingDigest === expected.samplingDigest &&
    ratingV2SubDigest(profile) === expected.profileDigests[id] &&
    benchmark.metadata.profileDigests[id] === expected.profileDigests[id] &&
    distribution.identityDigest === expected.identities[`${id}:${slot}:${main}`]
  )
    return distribution.quantiles;
}

function adapt(sources: RatingV2Sources | PackedRatingV2Sources): score.ProbabilityRatingV2Sources {
  return {
    ...sources,
    unavailableDistributionReason: 'benchmark-unavailable',
    percentile(piece, utility) {
      const quantiles = quantilesFor(sources, sources.profile!, piece.slot, piece.mainStat.key);
      return quantiles ? lookupDenseCdf(quantiles, utility) : undefined;
    }
  };
}
export const ratingV2Contributions = score.ratingV2Contributions;
export function scoreRatingV2Piece(
  piece: NormalizedRelicPiece,
  id: string,
  sources: RatingV2Sources | PackedRatingV2Sources,
  alpha?: number
) {
  return score.scoreRatingV2Piece(piece, id, adapt(sources), alpha);
}
export function scoreRatingV2Build(
  input: RatingV2BuildInput,
  sources: RatingV2Sources | PackedRatingV2Sources,
  alpha?: number
) {
  return score.scoreRatingV2Build(input, adapt(sources), alpha);
}
export function scoreNormalizedPlayerBuild(
  input: NormalizedPlayerBuildInput,
  sources: RatingV2Sources | PackedRatingV2Sources
) {
  return score.scoreNormalizedPlayerBuild(input, adapt(sources));
}
