import type { PlayerRuntimeAffix } from '../../player/runtime-data.js';
import type { RelicStatKey } from '../stat-registry.js';
import type { RatingV2Profile } from '../v2/profile.js';
import type { CompiledProbabilityModel } from './probability-model.js';

export interface Fraction {
  numerator: bigint;
  denominator: bigint;
}

export function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

export function fraction(numerator: bigint, denominator: bigint): Fraction {
  if (denominator <= 0n) throw new Error('Invalid utility denominator');
  const divisor = gcd(numerator, denominator);
  return { numerator: numerator / divisor, denominator: denominator / divisor };
}

export function decimal(value: number): Fraction {
  if (!Number.isFinite(value)) throw new Error('Invalid finite decimal');
  const [mantissa, exponent = '0'] = String(value).split('e');
  const [whole, places = ''] = mantissa.split('.');
  const scale = places.length - Number(exponent);
  const digits = BigInt(whole + places);
  return scale < 0
    ? fraction(digits * 10n ** BigInt(-scale), 1n)
    : fraction(digits, 10n ** BigInt(scale));
}

export function add(a: Fraction, b: Fraction): Fraction {
  return fraction(
    a.numerator * b.denominator + b.numerator * a.denominator,
    a.denominator * b.denominator
  );
}

function multiply(a: Fraction, b: Fraction): Fraction {
  return fraction(a.numerator * b.numerator, a.denominator * b.denominator);
}

export type EffectiveWeights = Partial<Record<RelicStatKey, number | Fraction>>;

export function profileEffectiveWeights(
  profile: Pick<RatingV2Profile, 'effectiveSubWeights' | 'subWeights'>
): EffectiveWeights {
  const weights: EffectiveWeights = { ...profile.effectiveSubWeights };
  for (const key of ['HPDelta', 'AttackDelta', 'DefenceDelta'] as const) {
    const source = profile.subWeights[key];
    if (source?.state === 'present')
      weights[key] = multiply(decimal(source.preference), fraction(4n, 9n));
  }
  return weights;
}

export interface UtilityInput {
  key: RelicStatKey;
  value: number;
  rolls?: { affix: PlayerRuntimeAffix; count: number; step: number };
}

export function compileUtility(model: CompiledProbabilityModel, weights: EffectiveWeights) {
  const coefficients = model.substats.map(({ key, affix }) => {
    const input = weights[key] ?? 0;
    const weight = typeof input === 'number' ? decimal(input) : input;
    if (weight.denominator <= 0n || weight.numerator < 0n || weight.numerator > weight.denominator)
      throw new Error('Invalid effective weight');
    const base = decimal(affix.baseValue);
    const step = decimal(affix.stepValue!);
    const high = add(base, multiply(step, fraction(BigInt(affix.stepNum!), 1n)));
    const factor = multiply(weight, fraction(high.denominator, high.numerator));
    return { key, weight, factor, base: multiply(base, factor), step: multiply(step, factor) };
  });
  const denominator = coefficients
    .flatMap(({ base, step }) => [base, step])
    .reduce((common, next) => (common / gcd(common, next.denominator)) * next.denominator, 1n);
  const units = (value: Fraction) => value.numerator * (denominator / value.denominator);
  const factors = new Map(coefficients.map(({ key, factor }) => [key, factor]));
  return {
    denominator,
    weightKey: coefficients
      .map(({ weight }) => {
        const normalized = fraction(weight.numerator, weight.denominator);
        return `${normalized.numerator}/${normalized.denominator}`;
      })
      .join(','),
    terms: coefficients.map(({ base, step }) => ({ base: units(base), step: units(step) })),
    threshold(input: readonly UtilityInput[]): bigint {
      let total = fraction(0n, 1n);
      for (const { key, value, rolls } of input) {
        const factor = factors.get(key);
        if (!factor) throw new Error(`Unknown utility stat ${key}`);
        if (factor.numerator === 0n) continue;
        const actual = rolls
          ? add(
              multiply(decimal(rolls.affix.baseValue), fraction(BigInt(rolls.count), 1n)),
              multiply(decimal(rolls.affix.stepValue!), fraction(BigInt(rolls.step), 1n))
            )
          : decimal(value);
        total = add(total, multiply(actual, factor));
      }
      return floorOnLattice(total, denominator);
    }
  };
}

export function floorOnLattice(value: Fraction, denominator: bigint): bigint {
  const scaled = value.numerator * denominator;
  const quotient = scaled / value.denominator;
  return scaled < 0n && scaled % value.denominator !== 0n ? quotient - 1n : quotient;
}
