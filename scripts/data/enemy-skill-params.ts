import type { DecimalString } from '../../src/lib/domain/endgame.js';
import { parseDecimal } from './decimal.js';
import { evaluateStaticExpression, type StaticValueReader } from './static-postfix.js';

type Raw = Record<string, any>;

export function skillDecimal(value: unknown): DecimalString | undefined {
  const source = value && typeof value === 'object' && 'Value' in value ? value.Value : value;
  try {
    return parseDecimal(String(source));
  } catch {
    return undefined;
  }
}

/** The supplied override positions replace base positions; absent positions retain their base value. */
export function effectiveSkillParams(skill: Raw, monster: Raw): Array<DecimalString | undefined> {
  const skillId = String(skill.SkillID);
  const base = (Array.isArray(skill.ParamList) ? skill.ParamList : []).map(skillDecimal);
  const matches = (
    Array.isArray(monster.OverrideSkillParams) ? monster.OverrideSkillParams : []
  ).filter((row: Raw) => String(row.BOKJJKFCFME) === skillId);
  if (matches.length > 1) return [];
  const override = matches[0]?.PBLPLDJKPEI;
  if (matches.length && !Array.isArray(override)) return [];
  for (const [index, value] of (override ?? []).entries()) base[index] = skillDecimal(value);
  return base;
}

/** Read only concrete Monster SkillParam bindings from the Character's declaration. */
export function skillParamReader(
  params: ReadonlyMap<string, readonly (DecimalString | undefined)[]>,
  dynamicFloats: Raw
): StaticValueReader {
  return (hash) => {
    const read = dynamicFloats[String(hash)]?.ReadInfo;
    if (!read || read.Type === 'None') return undefined;
    if (read.Type !== 'SkillParam') return { reason: 'runtime-read' };
    if (typeof read.TriggerKey !== 'string' || !Number.isSafeInteger(read.Index) || read.Index < 0)
      return { reason: 'invalid-skill-param' };
    return params.get(read.TriggerKey)?.[read.Index];
  };
}

export function resolveSkillValue(
  value: unknown,
  params: ReadonlyMap<string, readonly (DecimalString | undefined)[]>,
  dynamicFloats: Raw,
  mode: 'multi-hash' | 'legacy-skill' = 'multi-hash'
): DecimalString | undefined {
  const result = evaluateStaticExpression(
    value,
    skillParamReader(params, dynamicFloats),
    mode,
    false
  );
  return 'value' in result ? result.value : undefined;
}

export function normalizedActionShift(
  value: DecimalString
): { kind: 'advance' | 'delay'; ratio: DecimalString } | undefined {
  if (/^-?0+(?:\.0+)?$/.test(value)) return undefined;
  if (value.startsWith('-')) {
    const ratio = parseDecimal(value.slice(1));
    return { kind: 'advance', ratio };
  }
  return { kind: 'delay', ratio: value };
}
