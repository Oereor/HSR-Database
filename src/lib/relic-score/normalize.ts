import type { ResolvedPlayerRelic } from '../player/relic-affixes.js';
import { isRelicStatKey, relicStatSemantics } from './stat-registry.js';
import { relicSlotFromNumber } from './reference.js';
import type { NormalizationReason, NormalizedRelicPiece } from './types.js';

type Failure = { status: 'unavailable' | 'invalid'; reason: NormalizationReason; detail?: string };
declare const normalizedPlayerPiece: unique symbol;
export type NormalizedPlayerPiece = NormalizedRelicPiece & {
  readonly [normalizedPlayerPiece]: true;
};
type PieceNormalization = { status: 'valid'; piece: NormalizedPlayerPiece } | Failure;
function fail(status: Failure['status'], reason: NormalizationReason, detail?: string): Failure {
  return { status, reason, ...(detail ? { detail } : {}) };
}
export function normalizePiece({
  source: relic,
  identity,
  main,
  subAffixes
}: ResolvedPlayerRelic): PieceNormalization {
  if (!identity) return fail('unavailable', 'UNKNOWN_RELIC', relic.tid);
  const slot = relicSlotFromNumber(relic.type);
  if (!slot || identity.slot !== relic.type) return fail('invalid', 'SLOT_MISMATCH', relic.tid);
  if (!Number.isSafeInteger(identity.rarity) || !Number.isSafeInteger(identity.maxLevel))
    return fail('unavailable', 'UNKNOWN_RARITY', relic.tid);
  if (!Number.isSafeInteger(relic.level) || relic.level < 0 || relic.level > identity.maxLevel!)
    return fail('invalid', 'INVALID_LEVEL', relic.tid);
  if (!main) return fail('unavailable', 'UNKNOWN_AFFIX', `${relic.tid}:main`);
  const {
    affix: { propertyType: mainType },
    value: mainValue
  } = main;
  if (!isRelicStatKey(mainType) || !relicStatSemantics(mainType).mainSlots.includes(slot))
    return fail('invalid', 'INVALID_MAIN_STAT', relic.tid);
  if (!Number.isFinite(mainValue) || mainValue <= 0)
    return fail('unavailable', 'NONFINITE_VALUE', `${relic.tid}:main`);
  const seenStats = new Set<string>();
  const substats: NormalizedRelicPiece['substats'] = [];
  for (const { source: sub, affix, value } of subAffixes) {
    if (!affix) return fail('unavailable', 'UNKNOWN_AFFIX', `${relic.tid}:sub:${sub.affixId}`);
    if (!isRelicStatKey(affix.propertyType) || !relicStatSemantics(affix.propertyType).canBeSubstat)
      return fail('invalid', 'INVALID_SUBSTAT', relic.tid);
    if (affix.propertyType === mainType) return fail('invalid', 'MAIN_SUB_CONFLICT', relic.tid);
    if (seenStats.has(affix.propertyType)) return fail('invalid', 'DUPLICATE_SUBSTAT', relic.tid);
    seenStats.add(affix.propertyType);
    if (!Number.isSafeInteger(sub.cnt) || sub.cnt < 1)
      return fail('invalid', 'INVALID_ROLL_COUNT', relic.tid);
    const step = sub.step ?? 0;
    if (!Number.isSafeInteger(step) || step < 0) return fail('invalid', 'INVALID_STEP', relic.tid);
    if (!Number.isFinite(value) || value <= 0)
      return fail('unavailable', 'NONFINITE_VALUE', `${relic.tid}:sub:${sub.affixId}`);
    substats.push({
      key: affix.propertyType,
      value,
      occurrenceCount: sub.cnt,
      cumulativeStep: step,
      rollCount: { status: 'exact', count: sub.cnt, source: 'provider' }
    });
  }
  return {
    status: 'valid',
    piece: {
      slot,
      relicId: relic.tid,
      setId: identity.setId,
      rarity: identity.rarity!,
      level: relic.level,
      mainStat: { key: mainType, value: mainValue },
      substats
    } as NormalizedPlayerPiece
  };
}
