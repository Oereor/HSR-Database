import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { evaluateAdjacentWrite, evaluateStaticExpression } from './expression.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const file = path.join(repo, 'data/audit/enemy-v4/effective-tasks.tsv');
const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
const writes = new Map<string, { fields: unknown; value: string }>();
const candidates = new Map<
  string,
  {
    predecessor: string;
    binding: string;
    page: boolean;
    task: string;
    character: string;
    field: string;
    location: string;
    operand: unknown;
    hash: number;
  }
>();

function operandAt(value: unknown, pointer: string): unknown {
  for (const field of pointer.slice(1).split('/')) {
    if (!value || typeof value !== 'object') return undefined;
    value = (value as Record<string, unknown>)[field];
  }
  return value;
}

let first = true;
for await (const line of lines) {
  if (first) {
    assert.equal(
      line,
      'binding\tvisibility\tcharacter\tability\tfile\tpointer\ttask\tflags\tchain\ttarget\tfields\toperands'
    );
    first = false;
    continue;
  }
  if (!line.includes('\tSetDynamicValue\t') && !line.includes('"outcome":"unresolved"')) continue;
  const [binding, visibility, character, , file, pointer, task, flags, chain, , raw, results] =
    line.split('\t');
  const position = /^(\/AbilityList\/\d+\/OnStart\/)(\d+)$/.exec(pointer);
  if (
    !position ||
    /callback|modifier|projectile|external|timeline|companion|lifecycle|inserted|other-caster|template-parameters|conditional/.test(
      flags
    )
  )
    continue;
  const contextKey = [binding, chain, file, ''].join('\t');
  const calculated = JSON.parse(results);
  if (task === 'SetDynamicValue' && typeof calculated['/Value']?.value === 'string') {
    writes.set(contextKey + pointer, {
      fields: JSON.parse(raw),
      value: calculated['/Value'].value
    });
  }
  const index = Number(position[2]);
  if (index === 0) continue;
  for (const [field, result] of Object.entries<Record<string, unknown>>(calculated)) {
    if (
      result.outcome !== 'unresolved' ||
      !['unbound-hash-or-local-variable', 'read-info:None'].includes(String(result.reason)) ||
      typeof result.hash !== 'number'
    )
      continue;
    const operand = operandAt(JSON.parse(raw), field);
    if (operandAt(operand, '/PostfixExpr/DynamicHashes/0') !== result.hash) continue;
    if (operandAt(operand, '/PostfixExpr/DynamicHashes/length') !== 1) continue;
    const predecessor = contextKey + position[1] + (index - 1);
    candidates.set(contextKey + pointer + field, {
      predecessor,
      binding,
      character,
      page: visibility === 'page',
      location: file + '#' + pointer,
      task,
      field,
      operand,
      hash: result.hash
    });
  }
}

const examples: Record<string, unknown>[] = [];
const allBindings = new Map<string, Set<string>>();
const pageBindings = new Map<string, Set<string>>();
const counts: Record<string, number> = {};
const byTaskField: Record<string, number> = {};
const exampleGroups = new Set<string>();
function tally(table: Map<string, Set<string>>, scope: string, binding: string) {
  const set = table.get(scope) ?? new Set<string>();
  set.add(binding);
  table.set(scope, set);
}
function bump(table: Record<string, number>, key: string) {
  table[key] = (table[key] ?? 0) + 1;
}

for (const candidate of candidates.values()) {
  const write = writes.get(candidate.predecessor);
  if (!write || !write.fields || typeof write.fields !== 'object') continue;
  // The shared audit resolved the write's RHS in the same concrete callable context.
  const resolvedWrite = {
    ...write.fields,
    Value: { IsDynamic: false, FixedValue: { Value: write.value } }
  };
  const source = evaluateAdjacentWrite(resolvedWrite, candidate.hash, () => undefined);
  if (!('value' in source)) continue;
  const read = evaluateStaticExpression(candidate.operand, (hash) =>
    hash === candidate.hash ? source.value : undefined
  );
  if (!('value' in read)) continue;
  bump(counts, source.scope);
  if (candidate.page) bump(counts, source.scope + '-page');
  bump(byTaskField, [source.scope, candidate.task, candidate.field].join('|'));
  tally(allBindings, source.scope, candidate.binding);
  if (candidate.page) tally(pageBindings, source.scope, candidate.binding);
  const group = [source.scope, candidate.task, candidate.field, candidate.location].join('|');
  if (!exampleGroups.has(group) || candidate.binding.startsWith('4014012:4014012:')) {
    exampleGroups.add(group);
    examples.push({
      scope: source.scope,
      binding: candidate.binding,
      page: candidate.page,
      character: candidate.character,
      write: candidate.predecessor.split('\t').slice(-2).join('#'),
      read: candidate.location,
      rawWrite: operandAt(write.fields, '/Value'),
      hash: candidate.hash,
      field: candidate.field,
      value: read.value
    });
  }
}

function sizes(table: Map<string, Set<string>>) {
  return Object.fromEntries([...table].sort().map(([scope, set]) => [scope, set.size]));
}
const outputs = {
  examinedUnresolvedSingleHashReads: candidates.size,
  adjacentStaticWrites: writes.size,
  newOperandCalls: counts,
  newBindings: sizes(allBindings),
  newPageBindings: sizes(pageBindings),
  byTaskField: Object.fromEntries(Object.entries(byTaskField).sort()),
  examples
};
console.log(JSON.stringify(outputs, null, 2));
