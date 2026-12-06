import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { decimalEquals } from '../../../../scripts/data/decimal.js';
import { skillParamReader } from '../../../../scripts/data/enemy-skill-params.js';
import { readRaw, readTable } from '../../../../scripts/data/raw.js';
import { evaluateStaticExpression } from '../../../../scripts/data/static-postfix.js';
import { triggerParams } from '../../hit-energy-investigation/traversal.js';
import type { Raw } from '../../hit-energy-investigation/source.js';
import { resolveHistoricalSkillValue } from './legacy-skill-value.js';

const root = process.env.HSR_DATA_ROOT || '../TurnBasedGameData';
const tsv = process.argv[2] ?? 'data/audit/enemy-v4/effective-tasks.tsv';
const [monsters, skills] = await Promise.all([
  readTable<Raw>(root, 'MonsterConfig'),
  readTable<Raw>(root, 'MonsterSkillConfig')
]);
const monstersById = new Map(monsters.map((row) => [String(row.MonsterID), row]));
const skillsById = new Map(skills.map((row) => [String(row.SkillID), row]));
const characters = new Map<string, Raw>();
const params = new Map<string, ReturnType<typeof triggerParams>>();
const seen = new Set<string>();
const expandedBindings = new Set<string>();
const failures: Record<string, number> = {};
const mismatches: unknown[] = [];
let baselines = 0;
let equal = 0;
let expanded = 0;

function atPointer(value: Raw, pointer: string): unknown {
  return pointer
    .slice(1)
    .split('/')
    .reduce<unknown>((row, part) => {
      if (!row || typeof row !== 'object') return undefined;
      return (row as Raw)[part.replaceAll('~1', '/').replaceAll('~0', '~')];
    }, value);
}

for await (const line of createInterface({
  input: createReadStream(path.resolve(tsv)),
  crlfDelay: Infinity
})) {
  const [binding, visibility, characterFile, , file, pointer, , , , , fields, operands] =
    line.split('\t');
  if (visibility !== 'page' || !operands || !characterFile) continue;
  const [, monsterId] = binding.split(':');
  const monster = monstersById.get(monsterId);
  if (!monster) continue;
  if (!characters.has(characterFile))
    characters.set(characterFile, await readRaw(root, characterFile));
  const floats = characters.get(characterFile)?.DynamicValues?.Floats ?? {};
  if (!params.has(monsterId)) {
    const rows = (monster.SkillList ?? []).flatMap((id: unknown) => {
      const skill = skillsById.get(String(id));
      return skill ? [skill] : [];
    });
    params.set(monsterId, triggerParams(rows, monster));
  }
  const bound = params.get(monsterId)!;
  const read = skillParamReader(bound, floats);
  const task = JSON.parse(fields);
  for (const member of Object.keys(JSON.parse(operands))) {
    const key = JSON.stringify([binding, characterFile, file, pointer, member]);
    if (seen.has(key)) continue;
    const operand = atPointer(task, member);
    if (operand === undefined) continue;
    seen.add(key);
    const prior = resolveHistoricalSkillValue(operand, bound, floats);
    const next = evaluateStaticExpression(operand, read);
    if ('reason' in next) failures[next.reason] = (failures[next.reason] ?? 0) + 1;
    if (prior !== undefined) {
      baselines++;
      if ('value' in next && decimalEquals(prior, next.value)) equal++;
      else if (mismatches.length < 12)
        mismatches.push({ binding, file, pointer, member, prior, next });
    } else if ('value' in next) {
      expanded++;
      expandedBindings.add(binding);
    }
  }
}
console.log(
  JSON.stringify(
    {
      checked: seen.size,
      baselines,
      equal,
      expanded,
      expandedBindings: expandedBindings.size,
      failures,
      mismatches
    },
    null,
    2
  )
);
