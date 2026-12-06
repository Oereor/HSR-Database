import type { DecimalString } from '../../src/lib/domain/endgame.js';
import type { EnemyResourceAmount } from '../../src/lib/domain/types.js';
import {
  addDecimals,
  canonicalDecimal,
  decimalEquals,
  multiplyDecimals,
  parseDecimal
} from './decimal.js';
import { asTaskRecord } from './enemy-skill-tasks.js';
import { decodePostfix } from './static-postfix.js';

export type ResourceExpression =
  EnemyResourceAmount | { players: true } | { totalRatio: DecimalString };
export type ReadResourceExpression = (hash: number) => ResourceExpression | undefined;

const ZERO = parseDecimal('0');
const ONE = parseDecimal('1');
const NEGATIVE = parseDecimal('-1');
const fixed = (value: DecimalString) => ({ fixed: canonicalDecimal(value) });

export function resourceScaling(
  scaling: EnemyResourceAmount['scaling']
): ResourceExpression | undefined {
  return scaling === undefined ? undefined : { scaling, ratio: ONE };
}

/** Evaluate one property with an optional offset, or a fixed numerator divided by a proven player count. */
export function readResourceExpression(
  value: unknown,
  read: ReadResourceExpression
): ResourceExpression | undefined {
  const expression = asTaskRecord(value);
  if (expression?.IsDynamic !== true || Object.keys(expression).length !== 2) return undefined;
  const decoded = decodePostfix(expression.PostfixExpr);
  if ('reason' in decoded) return undefined;
  const stack: ResourceExpression[] = [];
  for (const instruction of decoded.instructions) {
    switch (instruction.kind) {
      case 'read': {
        const operand = read(instruction.hash);
        if (!operand) return undefined;
        stack.push(operand);
        break;
      }
      case 'fixed':
        stack.push(fixed(instruction.value));
        break;
      case 'negate':
        return undefined;
      default: {
        const right = stack.pop()!;
        const left = stack.pop()!;
        if ('totalRatio' in left || 'totalRatio' in right || 'players' in left) return undefined;
        if ('players' in right) {
          if (instruction.kind !== 'divide' || left.scaling || left.fixed === undefined)
            return undefined;
          stack.push({ totalRatio: canonicalDecimal(left.fixed) });
          break;
        }
        if (left.scaling && right.scaling) return undefined;
        const symbol = left.scaling ? left : right.scaling ? right : undefined;
        const scalar = left.scaling ? right.fixed : left.fixed;
        let result: ResourceExpression;
        if (instruction.kind === 'add' || instruction.kind === 'subtract') {
          const sign = instruction.kind === 'subtract' ? NEGATIVE : ONE;
          const offset = canonicalDecimal(
            addDecimals([left.fixed ?? ZERO, multiplyDecimals([right.fixed ?? ZERO, sign])])
          );
          result = symbol
            ? {
                scaling: symbol.scaling!,
                ratio: canonicalDecimal(
                  multiplyDecimals([symbol.ratio!, left.scaling ? ONE : sign])
                ),
                ...(decimalEquals(offset, ZERO) ? {} : { fixed: offset })
              }
            : fixed(offset);
        } else if (instruction.kind === 'multiply' && scalar !== undefined) {
          const coefficient = canonicalDecimal(
            multiplyDecimals([symbol?.ratio ?? right.fixed!, scalar])
          );
          result = symbol
            ? {
                scaling: symbol.scaling!,
                ratio: coefficient,
                ...(symbol.fixed ? fixed(multiplyDecimals([symbol.fixed, scalar])) : {})
              }
            : fixed(coefficient);
        } else return undefined;
        if (Object.values(result).some((part) => typeof part === 'string' && part.length > 256))
          return undefined;
        stack.push(result);
      }
    }
  }
  return stack[0];
}

export function exactlyOneRead(value: unknown): number | undefined {
  const raw = asTaskRecord(value);
  if (raw?.IsDynamic !== true || Object.keys(raw).length !== 2) return undefined;
  const decoded = decodePostfix(raw.PostfixExpr);
  if ('reason' in decoded || decoded.instructions.length !== 1) return undefined;
  const [instruction] = decoded.instructions;
  return instruction.kind === 'read' ? instruction.hash : undefined;
}
