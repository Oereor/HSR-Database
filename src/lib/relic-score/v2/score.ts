import type { RelicSlot } from '../../domain/types.js';
import { lookupDenseCdf } from '../benchmark/cdf.js';
import type { RelicScoreReferenceData } from '../reference.js';
import { RELIC_SLOTS, RELIC_SCORE_CONFIG } from '../scoring-config.js';
import {
  evaluateSetIntegrity,
  summarizeEffectiveHits,
  type EffectiveHits,
  type SetIntegrity
} from '../metrics.js';
import { isRelicStatKey, relicStatSemantics, type RelicStatKey } from '../stat-registry.js';
import type { NormalizedRelicPiece } from '../types.js';
import { substatRollEquivalent, weightedSubUtility } from './utility.js';
import type { RatingV2Profile } from './profile.js';
import type { NormalizedPlayerBuildInput, RatingV2BuildInput } from './normalize.js';
import {
  ratingV2SubDigest,
  validateRatingV2Benchmark,
  type RatingV2Benchmark,
  type RatingV2ExpectedBenchmark
} from './benchmark.js';

export const RATING_V2_ALPHA = 0.35;
export type RatingV2Reason =
  | 'profile-unavailable'
  | 'profile-review-required'
  | 'main-weight-unavailable'
  | 'benchmark-unavailable'
  | 'piece-unavailable'
  | 'incomplete-build';
export type RatingV2Result<T> =
  { status: 'available'; value: T } | { status: 'unavailable'; reason: RatingV2Reason };
export interface RatingV2Piece {
  slot: RelicSlot;
  score: number;
  mainMode: 'fixed' | 'continuous' | 'explicit-agnostic';
  mainSuitability: number | null;
  mainCompletion: number | null;
  mainContribution: number;
  subContribution: number;
  benchmarkPercentile: number;
  rawSubUtility: number;
  effectiveHits: EffectiveHits;
  substats: Array<{
    key: NormalizedRelicPiece['mainStat']['key'];
    weight: number;
    rollEq: number;
    utility: number;
    effectiveHit: number | null;
  }>;
}
export interface RatingV2Build {
  score: number;
  statCompletion: number;
  mainContribution: number;
  subContribution: number;
  setIntegrity: SetIntegrity;
  effectiveHits: EffectiveHits;
}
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
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const isFraction = (value: number | null) =>
  value !== null && Number.isFinite(value) && value >= 0 && value <= 1;
export function ratingV2Contributions(
  mode: RatingV2Piece['mainMode'],
  suitability: number | null,
  completion: number | null,
  percentile: number,
  alpha = RATING_V2_ALPHA
) {
  if (
    !isFraction(percentile) ||
    !isFraction(alpha) ||
    (mode === 'continuous' && (!isFraction(suitability) || !isFraction(completion)))
  )
    throw new Error('Invalid Rating V2 contribution input');
  const mainContribution = mode === 'continuous' ? alpha * suitability! * completion! : 0;
  const subContribution = (mode === 'continuous' ? 1 - alpha : 1) * percentile;
  return {
    mainContribution,
    subContribution,
    score: 100 * clamp(mainContribution + subContribution)
  };
}
function validPieceShape(piece: NormalizedRelicPiece): boolean {
  if (
    !RELIC_SLOTS.includes(piece.slot) ||
    !isRelicStatKey(piece.mainStat.key) ||
    !relicStatSemantics(piece.mainStat.key).mainSlots.includes(piece.slot) ||
    !Number.isFinite(piece.mainStat.value) ||
    piece.mainStat.value <= 0 ||
    !Number.isSafeInteger(piece.rarity) ||
    !Number.isSafeInteger(piece.level) ||
    piece.level < 0
  )
    return false;
  const seen = new Set<RelicStatKey>();
  for (const sub of piece.substats) {
    if (
      !isRelicStatKey(sub.key) ||
      !relicStatSemantics(sub.key).canBeSubstat ||
      sub.key === piece.mainStat.key ||
      seen.has(sub.key) ||
      !Number.isFinite(sub.value) ||
      sub.value <= 0 ||
      !Number.isSafeInteger(sub.occurrenceCount) ||
      sub.occurrenceCount < 1 ||
      !Number.isSafeInteger(sub.cumulativeStep) ||
      sub.cumulativeStep < 0
    )
      return false;
    seen.add(sub.key);
  }
  return true;
}

function scorePiece(
  piece: NormalizedRelicPiece,
  characterId: string,
  sources: RatingV2Sources | PackedRatingV2Sources,
  alpha: number,
  normalizedByPlayer: boolean
): RatingV2Result<RatingV2Piece> {
  const unavailable = (reason: RatingV2Reason): RatingV2Result<RatingV2Piece> => ({
    status: 'unavailable',
    reason
  });
  const profile = sources.profile;
  if (!profile || profile.characterId !== characterId) return unavailable('profile-unavailable');
  if (profile.status !== 'ready' || profile.anomalies.length)
    return unavailable('profile-review-required');
  if (
    piece.rarity < 1 ||
    piece.rarity > 5 ||
    piece.level > piece.rarity * 3 ||
    piece.substats.length > 4 ||
    (!normalizedByPlayer && !validPieceShape(piece))
  )
    return unavailable('piece-unavailable');
  const reference = sources.reference.mainAt15[piece.slot]?.[piece.mainStat.key];
  if (!reference || !Number.isFinite(reference) || reference <= 0)
    return unavailable('piece-unavailable');
  const slot = profile.slots[piece.slot];
  const state = profile.mainWeights[piece.mainStat.key];
  if (
    slot.mode === 'continuous' &&
    (!state || !(slot.maximum! > 0) || !Number.isFinite(slot.maximum))
  )
    return unavailable('main-weight-unavailable');
  const quantiles = quantilesFor(sources, profile, piece.slot, piece.mainStat.key);
  if (!quantiles) return unavailable('benchmark-unavailable');
  try {
    const weights = profile.effectiveSubWeights;
    const recommended = profile.recommendation.subStatPropertyTypes;
    const substats: RatingV2Piece['substats'] = [];
    let rawSubUtility = 0;
    let known = 0;
    let unknown = 0;
    for (const sub of piece.substats) {
      const { key } = sub;
      const weight = weights[key] ?? 0;
      const rollEq = substatRollEquivalent(sub.value, sources.reference.subHighRoll[key]!);
      const utility = weightedSubUtility(rollEq, weight);
      rawSubUtility += utility;
      let effectiveHit: number | null = 0;
      if (recommended.includes(key)) {
        if (sub.rollCount.status === 'exact') {
          effectiveHit = sub.rollCount.count;
          known += effectiveHit;
        } else {
          effectiveHit = null;
          unknown++;
        }
      }
      substats.push({ key, weight, rollEq, utility, effectiveHit });
    }
    const percentile = lookupDenseCdf(quantiles, rawSubUtility);
    const mainSuitability =
      slot.mode === 'continuous' ? clamp(state!.weight / slot.maximum!) : null;
    const mainCompletion =
      slot.mode === 'continuous' ? clamp(piece.mainStat.value / reference) : null;
    return {
      status: 'available',
      value: {
        slot: piece.slot,
        mainMode: slot.mode,
        mainSuitability,
        mainCompletion,
        ...ratingV2Contributions(slot.mode, mainSuitability, mainCompletion, percentile, alpha),
        benchmarkPercentile: percentile,
        rawSubUtility,
        effectiveHits: summarizeEffectiveHits(known, unknown),
        substats
      }
    };
  } catch {
    return unavailable('piece-unavailable');
  }
}
export function scoreRatingV2Piece(
  piece: NormalizedRelicPiece,
  characterId: string,
  sources: RatingV2Sources | PackedRatingV2Sources,
  alpha = RATING_V2_ALPHA
): RatingV2Result<RatingV2Piece> {
  return scorePiece(piece, characterId, sources, alpha, false);
}

function scoreBuild(
  input: RatingV2BuildInput,
  sources: RatingV2Sources | PackedRatingV2Sources,
  alpha: number,
  normalizedByPlayer: boolean
) {
  const pieces: RatingV2Result<RatingV2Piece>[] = [];
  const slots = new Set<RelicSlot>();
  let unavailable: { status: 'unavailable'; reason: RatingV2Reason } | undefined;
  let mainContribution = 0;
  let subContribution = 0;
  let known = 0;
  let unknown = 0;
  for (const piece of input.relics) {
    const scored = scorePiece(piece, input.characterId, sources, alpha, normalizedByPlayer);
    pieces.push(scored);
    slots.add(piece.slot);
    if (scored.status === 'unavailable') {
      unavailable ??= scored;
      continue;
    }
    const weight = RELIC_SCORE_CONFIG.slots[piece.slot];
    mainContribution += weight * scored.value.mainContribution;
    subContribution += weight * scored.value.subContribution;
    known += scored.value.effectiveHits.known;
    unknown += scored.value.effectiveHits.unknownRecommendedSubstats;
  }
  let build: RatingV2Result<RatingV2Build>;
  if (slots.size !== input.relics.length)
    build = { status: 'unavailable', reason: 'piece-unavailable' };
  else if (RELIC_SLOTS.some((slot) => !slots.has(slot)))
    build = { status: 'unavailable', reason: 'incomplete-build' };
  else if (unavailable) build = unavailable;
  else {
    const statCompletion = clamp(mainContribution + subContribution);
    const setIntegrity = evaluateSetIntegrity(input.relics, sources.profile!.recommendation);
    build = {
      status: 'available',
      value: {
        score: 100 * clamp(0.95 * statCompletion + 0.05 * setIntegrity.total),
        statCompletion,
        mainContribution,
        subContribution,
        setIntegrity,
        effectiveHits: summarizeEffectiveHits(known, unknown)
      }
    };
  }
  return { build, pieces };
}

export function scoreRatingV2Build(
  input: RatingV2BuildInput,
  sources: RatingV2Sources | PackedRatingV2Sources,
  alpha = RATING_V2_ALPHA
) {
  return scoreBuild(input, sources, alpha, false);
}

/** Fresh pieces from the Player normalizer already satisfy the per-affix shape checks. */
export function scoreNormalizedPlayerBuild(
  input: NormalizedPlayerBuildInput,
  sources: RatingV2Sources | PackedRatingV2Sources
) {
  return scoreBuild(input, sources, RATING_V2_ALPHA, true);
}
