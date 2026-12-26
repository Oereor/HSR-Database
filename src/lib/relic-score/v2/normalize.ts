import type { CanonicalPlayerCharacterBuild } from '../../player/canonical.js';
import type { PlayerRuntimeData } from '../../player/runtime-data.js';
import { resolvePlayerRelics } from '../../player/relic-affixes.js';
import type { RelicSlot } from '../../domain/types.js';
import { normalizePiece, type NormalizedPlayerPiece } from '../normalize.js';
import { relicSlotFromNumber } from '../reference.js';
import { RELIC_SLOTS } from '../scoring-config.js';
import type { NormalizedRelicPiece, NormalizationReason } from '../types.js';

export interface RatingV2BuildInput<Piece extends NormalizedRelicPiece = NormalizedRelicPiece> {
  characterId: string;
  relics: Piece[];
}
export type NormalizedPlayerBuildInput = RatingV2BuildInput<NormalizedPlayerPiece>;
export type RatingV2Normalization<Input extends RatingV2BuildInput = RatingV2BuildInput> =
  | { status: 'valid'; input: Input }
  | {
      status: 'invalid' | 'unavailable';
      reason: NormalizationReason;
      partialInput: Input;
      pieceFailures: Partial<
        Record<RelicSlot, { status: 'invalid' | 'unavailable'; reason: NormalizationReason }>
      >;
    };

/** Canonical affixes suffice; panel synthesis success is irrelevant to V2. */
export function normalizeRatingV2Build(
  build: CanonicalPlayerCharacterBuild,
  runtime: PlayerRuntimeData,
  relics = resolvePlayerRelics(build.relics, runtime)
): RatingV2Normalization<NormalizedPlayerBuildInput> {
  const input: NormalizedPlayerBuildInput = { characterId: build.avatarId, relics: [] };
  const pieceFailures: Extract<
    RatingV2Normalization,
    { status: 'invalid' | 'unavailable' }
  >['pieceFailures'] = {};
  const seen = new Set<RelicSlot>();
  let failure: { status: 'invalid' | 'unavailable'; reason: NormalizationReason } | undefined;
  for (const relic of relics) {
    const slot = relicSlotFromNumber(relic.source.type);
    if (!slot) {
      failure = { status: 'invalid', reason: 'SLOT_MISMATCH' };
      continue;
    }
    if (seen.has(slot)) {
      const duplicate = { status: 'invalid' as const, reason: 'DUPLICATE_SLOT' as const };
      failure ??= duplicate;
      pieceFailures[slot] = duplicate;
      continue;
    }
    seen.add(slot);
    const illegalStep = relic.subAffixes.some(
      ({ source: sub, affix }) =>
        Number.isSafeInteger(sub.cnt) &&
        sub.cnt >= 0 &&
        affix?.stepNum !== undefined &&
        (sub.step ?? 0) > sub.cnt * affix.stepNum
    );
    if (illegalStep) {
      const invalid = { status: 'invalid' as const, reason: 'INVALID_STEP' as const };
      failure = invalid;
      pieceFailures[slot] = invalid;
      continue;
    }
    const normalized = normalizePiece(relic);
    if (normalized.status === 'valid') input.relics.push(normalized.piece);
    else {
      failure ??= { status: normalized.status, reason: normalized.reason };
      pieceFailures[slot] = { status: normalized.status, reason: normalized.reason };
    }
  }
  if (RELIC_SLOTS.some((slot) => !seen.has(slot)))
    failure ??= { status: 'unavailable', reason: 'MISSING_SLOT' };
  input.relics.sort((a, b) => RELIC_SLOTS.indexOf(a.slot) - RELIC_SLOTS.indexOf(b.slot));
  return failure ? { ...failure, partialInput: input, pieceFailures } : { status: 'valid', input };
}
