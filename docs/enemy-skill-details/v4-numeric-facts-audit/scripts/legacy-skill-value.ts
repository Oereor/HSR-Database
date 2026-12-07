import type { DecimalString } from '../../../../src/lib/domain/endgame.js';
import { multiplyDecimals, parseDecimal } from '../../../../scripts/data/decimal.js';
import { skillDecimal } from '../../../../scripts/data/enemy-skill-params.js';

type Raw = Record<string, any>;

/** Resolve the supported single-parameter PostfixExpr shapes. */
export function resolveHistoricalSkillValue(
  value: unknown,
  params: ReadonlyMap<string, readonly (DecimalString | undefined)[]>,
  dynamicFloats: Raw
): DecimalString | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const source = value as Raw;
  if (source.IsDynamic === false) return skillDecimal(source.FixedValue);
  if (source.IsDynamic !== true) return undefined;
  const expression = source.PostfixExpr;
  const opcode = expression?.OpCodes;
  if (
    !['AQAR', 'AQAAAAQR', 'AQAOEQ=='].includes(opcode) ||
    !Array.isArray(expression.DynamicHashes) ||
    expression.DynamicHashes.length !== 1
  )
    return undefined;
  if (opcode === 'AQAR') {
    if ((expression.FixedValues?.length ?? 0) !== 0) return undefined;
  } else if (
    Object.keys(expression).length !== 3 ||
    !Number.isSafeInteger(expression.DynamicHashes[0]) ||
    !Array.isArray(expression.FixedValues) ||
    expression.FixedValues.length !== (opcode === 'AQAOEQ==' ? 0 : 1)
  )
    return undefined;
  const read = dynamicFloats[String(expression.DynamicHashes[0])]?.ReadInfo;
  if (read?.Type !== 'SkillParam' || typeof read.TriggerKey !== 'string') return undefined;
  // A shared dynamic key may legitimately read another trigger's parameters (e.g. bounce).
  const values = params.get(read.TriggerKey);
  if (!values || !Number.isSafeInteger(read.Index) || read.Index < 0) return undefined;
  const param = values[read.Index];
  if (!param || opcode === 'AQAR') return param;
  if (opcode === 'AQAOEQ==') return multiplyDecimals([param, parseDecimal('-1')]);
  const fixed = expression.FixedValues[0];
  if (
    !fixed ||
    typeof fixed !== 'object' ||
    Array.isArray(fixed) ||
    Object.keys(fixed).length !== 1 ||
    !('Value' in fixed)
  )
    return undefined;
  const factor = skillDecimal(fixed);
  return factor ? multiplyDecimals([param, factor]) : undefined;
}
