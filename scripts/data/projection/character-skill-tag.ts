import type {
  NeutralSkillCombatLevel,
  NeutralSkillVariant
} from '../../../src/lib/domain/neutral.js';
import type { Locale, TextProjectionContext, TextResolver } from '../localization.js';
import { isKnownSkillEffect } from '../skill-combat.js';

const unshippedMazeAttackTag = '16752756560315677817';
const mazeAttackFallback: Record<Locale, string> = {
  'zh-CN': '秘技攻击',
  en: 'Technique Attack'
};

export interface CharacterSkillTagDiagnostic {
  table: NonNullable<NeutralSkillCombatLevel['tagTable']>;
  skillId: string;
  level: number;
  locale: Locale;
  effectCode: string;
  reference?: string;
  status: 'available' | 'absent' | 'empty-source' | 'empty' | 'missing' | 'invalid' | 'unsupported';
  visibility: 'emitted' | 'hidden';
  reason: string;
  label?: string;
  fallback?: string;
}

export function projectCharacterSkillTag(
  skill: Pick<NeutralSkillVariant, 'id' | 'source' | 'visibility'>,
  combat: NeutralSkillCombatLevel,
  resolver: TextResolver,
  context: Pick<TextProjectionContext, 'gender' | 'nickname'> = {},
  onDiagnostic?: (diagnostic: CharacterSkillTagDiagnostic) => void
): string | undefined {
  const effectCode = combat.effectCode?.trim() ?? '';
  const ref = combat.tagSource?.ref;
  if (!effectCode && !ref && !combat.tagSourceEmpty) return undefined;

  const table =
    combat.tagTable ??
    (skill.source === 'memosprite'
      ? 'AvatarServantSkillConfig'
      : skill.source === 'avatar-global-buff'
        ? 'AvatarGlobalBuffConfig'
        : 'AvatarSkillConfig');
  const visibility = skill.visibility === 'hidden' ? 'hidden' : 'emitted';
  const reference = ref?.kind === 'hash' ? ref.hash : ref?.key;
  const known = isKnownSkillEffect(effectCode);
  const fallback =
    effectCode === 'MazeAttack'
      ? mazeAttackFallback[resolver.locale]
      : !known && effectCode
        ? effectCode
        : undefined;
  const provenance = {
    table,
    entity: 'character-skill',
    id: skill.id,
    field: `SkillTag.level.${combat.level}`
  };
  const diagnosticDisposition = {
    requirement: visibility === 'emitted' && effectCode ? 'required' : 'optional',
    visibility,
    fallbackUsed: Boolean(fallback),
    productRouteReachability: visibility === 'emitted' ? 'reachable' : 'unreachable'
  } as const;
  const report = (
    status: CharacterSkillTagDiagnostic['status'],
    reason: string,
    label?: string,
    usedFallback?: string
  ) =>
    onDiagnostic?.({
      table,
      skillId: skill.id,
      level: combat.level,
      locale: resolver.locale,
      effectCode,
      reference,
      status,
      visibility,
      reason,
      ...(label ? { label } : {}),
      ...(usedFallback ? { fallback: usedFallback } : {})
    });
  const result =
    combat.tagSource &&
    resolver.projectGameText(combat.tagSource, {
      ...context,
      provenance,
      diagnosticDisposition,
      requireVisibleText: true
    });
  if (!result) resolver.recordAbsent(provenance, diagnosticDisposition);

  const fail = (status: CharacterSkillTagDiagnostic['status'], reason: string): never => {
    report(status, reason);
    throw new Error(
      `[${table}.${skill.id}:${combat.level}.SkillTag] ${resolver.locale} ${reason} (ref=${reference ?? 'none'}, visibility=${visibility})`
    );
  };
  if (result?.status === 'available') {
    if (!effectCode && visibility === 'emitted')
      fail('available', 'official label has no SkillEffect code');
    if (visibility === 'hidden' || !known)
      report(
        'available',
        !effectCode
          ? 'no SkillEffect code'
          : !known
            ? 'unknown SkillEffect code'
            : 'hidden upstream label',
        result.value.markup
      );
    return result.value.markup;
  }
  if (result?.status === 'invalid' || result?.status === 'unsupported')
    fail(result.status, result.reason);
  const status = result?.status ?? (combat.tagSourceEmpty ? 'empty-source' : 'absent');
  const reason =
    status === 'missing'
      ? 'reference missing from locale TextMap'
      : status === 'empty'
        ? 'empty locale TextMap value'
        : status === 'empty-source'
          ? 'empty upstream SkillTag field'
          : 'absent upstream SkillTag field';
  const usedFallback =
    visibility === 'emitted' &&
    (!known ||
      (effectCode === 'MazeAttack' &&
        (status !== 'missing' || reference === unshippedMazeAttackTag)))
      ? fallback
      : undefined;
  if (effectCode && visibility === 'emitted' && !usedFallback) fail(status, reason);
  report(status, reason, undefined, usedFallback);
  return usedFallback;
}
