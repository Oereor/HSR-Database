import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildEnemySkillDetails } from '../../../../scripts/data/enemy-skill-details.js';
import { readTable } from '../../../../scripts/data/raw.js';
import { enemySkillNumericValues } from '../../../../scripts/data/enemy-skill-energy-audit.js';

const root = path.resolve(process.argv[2] ?? '../TurnBasedGameData');
const output = process.argv[3];
if (!output) throw Error('Expected an output path');
const tables = Object.fromEntries(
  await Promise.all(
    ['MonsterConfig', 'MonsterSkillConfig', 'MonsterTemplateConfig', 'MonsterStatusConfig'].map(
      async (key) => [key, await readTable(root, key)] as const
    )
  )
);
const diagnostics: Record<string, number> = {};
const reasonsByBinding: Record<string, Record<string, number>> = {};
const templates = new Map(
  tables.MonsterConfig.map((row) => [String(row.MonsterID), String(row.MonsterTemplateID)])
);
const diagnostic = (monster: string, skill: string, reason: string) => {
  diagnostics[reason] = (diagnostics[reason] ?? 0) + 1;
  const key = [templates.get(monster), monster, skill].join(':');
  const counts = (reasonsByBinding[key] ??= {});
  counts[reason] = (counts[reason] ?? 0) + 1;
};
const skills = await buildEnemySkillDetails(
  root,
  tables,
  diagnostic,
  diagnostic,
  undefined,
  diagnostic
);
const binding = Object.fromEntries(
  tables.MonsterConfig.flatMap((monster) =>
    [...(skills.get(String(monster.MonsterID)) ?? [])].map(([skill, detail]) => [
      [monster.MonsterTemplateID, monster.MonsterID, skill].join(':'),
      enemySkillNumericValues(detail)
    ])
  )
);
await writeFile(output, JSON.stringify({ binding, diagnostics, reasonsByBinding }));
console.log(Object.keys(binding).length, diagnostics);
