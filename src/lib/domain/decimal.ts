import type { DecimalString } from './endgame';

const DECIMAL_PATTERN = /^([+-]?)(\d+)(?:\.(\d+))?$/;

export function formatExactDecimal(value: DecimalString): string {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) throw new Error(`无效的正十进制字符串：${value}`);
  const integer = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(
    BigInt(match[1])
  );
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  return fraction ? `${integer}.${fraction}` : integer;
}

export const INTERNAL_STANCE_PER_TOUGHNESS = 3;

export function decimalParts(value: DecimalString): { coefficient: bigint; scale: number } {
  const match = DECIMAL_PATTERN.exec(value);
  if (!match) throw new Error(`无效的十进制字符串：${value}`);
  const fraction = match[3] ?? '';
  const sign = match[1] === '-' ? -1n : 1n;
  return { coefficient: sign * BigInt(`${match[2]}${fraction}`), scale: fraction.length };
}

export function decimalEquals(left: DecimalString, right: DecimalString): boolean {
  const a = decimalParts(left);
  const b = decimalParts(right);
  const scale = Math.max(a.scale, b.scale);
  return (
    a.coefficient * 10n ** BigInt(scale - a.scale) ===
    b.coefficient * 10n ** BigInt(scale - b.scale)
  );
}

export function divideDecimalByIntegerExact(
  value: DecimalString,
  divisor: number
): DecimalString | undefined {
  if (!Number.isSafeInteger(divisor) || divisor <= 0)
    throw new Error(`十进制除数必须是正安全整数，实际为 ${divisor}`);

  const { coefficient, scale } = decimalParts(value);
  const integerDivisor = BigInt(divisor);
  if (coefficient % integerDivisor !== 0n) return undefined;

  const negative = coefficient < 0n;
  const digits = (negative ? -coefficient : coefficient) / integerDivisor;
  let rendered = digits.toString();
  if (scale > 0) {
    rendered = rendered.padStart(scale + 1, '0');
    rendered = `${rendered.slice(0, -scale)}.${rendered.slice(-scale)}`;
  }
  return `${negative ? '-' : ''}${rendered}` as DecimalString;
}

// HSR stores stance in internal units. Player-facing toughness uses one point
// per three internal units after encounter scaling has been resolved.
export function internalStanceToToughness(
  internalStance: DecimalString
): DecimalString | undefined {
  return divideDecimalByIntegerExact(internalStance, INTERNAL_STANCE_PER_TOUGHNESS);
}
