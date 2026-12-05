import {
  addDecimals,
  canonicalDecimal,
  multiplyDecimals,
  parseDecimal
} from '../../../../scripts/data/decimal.js';
import { decimalParts } from '../../../../src/lib/domain/decimal.js';
import type { DecimalString } from '../../../../src/lib/domain/endgame.js';

type Failure = { reason: string; hash?: number; opcode?: number };
type Result = { value: DecimalString; dynamicReads: number } | Failure;
type Reader = (hash: number) => DecimalString | undefined | Failure;
type Tier = 'single-hash' | 'multi-hash';
type Instruction =
  | { kind: 'fixed'; value: DecimalString }
  | { kind: 'read'; hash: number }
  | { kind: 'add' | 'subtract' | 'multiply' | 'divide' | 'negate' };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function decimal(value: unknown): DecimalString | undefined {
  if (typeof value !== 'string' && !Number.isSafeInteger(value)) return undefined;
  try {
    const raw = String(value);
    if (raw.length > 128) return undefined;
    return parseDecimal(raw);
  } catch {
    return undefined;
  }
}

function wrappedDecimal(value: unknown): DecimalString | undefined {
  return record(value) && Object.keys(value).length === 1 ? decimal(value.Value) : undefined;
}

/** Return canonical Base64 bytes without accepting Node's permissive alphabet and padding. */
export function inspectPostfix(code: unknown): number[] | undefined {
  if (typeof code !== 'string' || !code.length || code.length > 1024) return undefined;
  const bytes = Buffer.from(code, 'base64');
  return bytes.toString('base64') === code ? [...bytes] : undefined;
}

function decode(
  raw: unknown,
  tier: Tier
): { instructions: Instruction[]; reads: number } | Failure {
  if (!record(raw) || Object.keys(raw).length !== 3) return { reason: 'expression-shape' };
  const { OpCodes, FixedValues, DynamicHashes } = raw;
  if (!Array.isArray(FixedValues) || !Array.isArray(DynamicHashes))
    return { reason: 'operand-pools' };
  const bytes = inspectPostfix(OpCodes);
  if (!bytes) return { reason: 'base64' };
  if (tier === 'single-hash' && DynamicHashes.length > 1) return { reason: 'multi-hash-tier' };
  const instructions: Instruction[] = [];
  const usedFixed = new Set<number>();
  const usedHashes = new Set<number>();
  let stackDepth = 0;

  for (let cursor = 0; cursor < bytes.length; cursor++) {
    const opcode = bytes[cursor];
    if (opcode === 0x11) {
      if (cursor !== bytes.length - 1) return { reason: 'trailing-instructions', opcode };
      if (stackDepth !== 1) return { reason: 'terminal-stack', opcode };
      if (usedFixed.size !== FixedValues.length || usedHashes.size !== DynamicHashes.length)
        return { reason: 'unused-operands', opcode };
      return { instructions, reads: usedHashes.size };
    }
    if (opcode === 0x00 || opcode === 0x01) {
      const index = bytes[++cursor];
      const pool = opcode === 0x00 ? FixedValues : DynamicHashes;
      if (index === undefined || index >= pool.length) return { reason: 'operand-index', opcode };
      if (opcode === 0x00) {
        const value = wrappedDecimal(pool[index]);
        if (value === undefined) return { reason: 'invalid-constant', opcode };
        instructions.push({ kind: 'fixed', value });
        usedFixed.add(index);
      } else {
        const hash = pool[index];
        if (!Number.isInteger(hash) || hash < -2147483648 || hash > 2147483647)
          return { reason: 'invalid-hash', opcode };
        instructions.push({ kind: 'read', hash });
        usedHashes.add(index);
      }
      stackDepth++;
      continue;
    }
    switch (opcode) {
      case 0x0e:
        if (stackDepth < 1) return { reason: 'stack-underflow', opcode };
        instructions.push({ kind: 'negate' });
        continue;
      case 0x02:
      case 0x03:
      case 0x04:
      case 0x05:
        if (stackDepth < 2) return { reason: 'stack-underflow', opcode };
        instructions.push({
          kind: (['add', 'subtract', 'multiply', 'divide'] as const)[opcode - 2]
        });
        stackDepth--;
        continue;
      default:
        return { reason: 'unknown-opcode', opcode };
    }
  }
  return { reason: 'missing-terminator' };
}

const minusOne = parseDecimal('-1');

function negate(value: DecimalString): DecimalString {
  return multiplyDecimals([value, minusOne]);
}

/** Long division only up to the output bound, with remainder-cycle detection. */
function divide(left: DecimalString, right: DecimalString): DecimalString | Failure {
  const a = decimalParts(left);
  const b = decimalParts(right);
  if (b.coefficient === 0n) return { reason: 'zero-divisor' };
  const negative = a.coefficient < 0n !== b.coefficient < 0n;
  const absolute = (n: bigint) => (n < 0n ? -n : n);
  const numerator = absolute(a.coefficient) * 10n ** BigInt(b.scale);
  const denominator = absolute(b.coefficient) * 10n ** BigInt(a.scale);
  const whole = numerator / denominator;
  const remainders = new Set<bigint>();
  let remainder = numerator % denominator;
  let fraction = '';
  while (remainder !== 0n) {
    if (remainders.has(remainder)) return { reason: 'nonterminating-decimal' };
    if (fraction.length === 128) return { reason: 'division-precision-limit' };
    remainders.add(remainder);
    remainder *= 10n;
    fraction += String(remainder / denominator);
    remainder %= denominator;
  }
  const sign = negative && numerator !== 0n ? '-' : '';
  return parseDecimal(`${sign}${whole}${fraction ? `.${fraction}` : ''}`);
}

/** Investigation-only evaluator. Reads must already be bound to the requested execution context. */
export function evaluateStaticExpression(
  value: unknown,
  readHash: Reader,
  tier: Tier = 'multi-hash'
): Result {
  if (!record(value)) return { reason: 'dynamic-value-shape' };
  if (value.IsDynamic === false && Object.keys(value).length === 2) {
    const fixed = wrappedDecimal(value.FixedValue);
    return fixed === undefined ? { reason: 'invalid-constant' } : { value: fixed, dynamicReads: 0 };
  }
  if (value.IsDynamic !== true || Object.keys(value).length !== 2)
    return { reason: 'dynamic-value-shape' };
  const decoded = decode(value.PostfixExpr, tier);
  if ('reason' in decoded) return decoded;

  const stack: DecimalString[] = [];
  for (const instruction of decoded.instructions) {
    if (instruction.kind === 'fixed') {
      stack.push(instruction.value);
    } else if (instruction.kind === 'read') {
      const hash = instruction.hash;
      const result = readHash(hash);
      if (typeof result === 'object') return { ...result, hash };
      const input = decimal(result);
      if (input === undefined)
        return { reason: result === undefined ? 'unbound-hash' : 'invalid-read-value', hash };
      stack.push(input);
    } else {
      // decode has already verified stack arity for every instruction.
      const right = stack.pop()!;
      if (instruction.kind === 'negate') {
        stack.push(negate(right));
        continue;
      }
      const left = stack.pop()!;
      let result: DecimalString | Failure;
      switch (instruction.kind) {
        case 'add':
          result = addDecimals([left, right]);
          break;
        case 'subtract':
          result = addDecimals([left, negate(right)]);
          break;
        case 'multiply':
          result = multiplyDecimals([left, right]);
          break;
        case 'divide':
          result = divide(left, right);
          break;
      }
      if (typeof result === 'object') return result;
      if (result.length > 256) return { reason: 'result-size-limit' };
      stack.push(result);
    }
  }
  return { value: canonicalDecimal(stack[0]), dynamicReads: decoded.reads };
}

/** The candidate text hash corroborated by the local engine audit. Scope still has to be proved. */
export function candidateDynamicHash(name: string): number {
  const parts = [5381, 5381];
  for (let index = 0; index < name.length; index++) {
    const part = index % 2;
    parts[part] = Math.imul(parts[part], 33) ^ name.charCodeAt(index);
  }
  return (parts[0] + Math.imul(parts[1], 1566083941)) | 0;
}

/** The caller must prove that both nodes are adjacent siblings in one linear invocation. */
export function evaluateAdjacentWrite(
  previousTask: unknown,
  hash: number,
  readBase: Reader
): (Extract<Result, { value: DecimalString }> & { scope: 'explicit' | 'inferred' }) | Failure {
  if (
    !record(previousTask) ||
    previousTask.$type !== 'RPG.GameCore.SetDynamicValue' ||
    Object.hasOwn(previousTask, 'TargetType')
  )
    return { reason: 'no-local-write', hash };
  const scope = previousTask.ContextScope;
  if (scope !== 'ContextAbility' && scope !== undefined)
    return { reason: 'unsupported-write-scope', hash };
  const key = record(previousTask.DynamicKey)
    ? previousTask.DynamicKey.Value
    : previousTask.DynamicKey;
  if (typeof key !== 'string' || !/^[\x20-\x7e]+$/.test(key) || hash !== candidateDynamicHash(key))
    return { reason: 'write-key-mismatch', hash };
  const result = evaluateStaticExpression(previousTask.Value, (source) =>
    source === hash ? { reason: 'self-reading-local-write' } : readBase(source)
  );
  return 'value' in result ? { ...result, scope: scope ? 'explicit' : 'inferred' } : result;
}
