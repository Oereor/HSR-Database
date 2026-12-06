import type { DecimalString } from '../../../../src/lib/domain/endgame.js';
import {
  dynamicKeyHash as candidateDynamicHash,
  evaluateStaticExpression,
  type StaticValueReader,
  type StaticValueFailure
} from '../../../../scripts/data/static-postfix.js';

export { candidateDynamicHash, evaluateStaticExpression };
export { inspectPostfix } from '../../../../scripts/data/static-postfix.js';
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** The caller must prove that both nodes are adjacent siblings in one linear invocation. */
export function evaluateAdjacentWrite(
  previousTask: unknown,
  hash: number,
  readBase: StaticValueReader
):
  | ({ value: DecimalString; dynamicReads: number } & { scope: 'explicit' | 'inferred' })
  | StaticValueFailure {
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
