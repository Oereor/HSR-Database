import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildEnemySkillFacts } from '../../../../src/lib/domain/enemy-skill-facts.js';
import type { Enemy, EnemySkillDetail } from '../../../../src/lib/domain/types.js';

type Detail = EnemySkillDetail & {
  statusEffects?: Array<
    NonNullable<EnemySkillDetail['statusEffects']>[number] & {
      layers?: { definitionMax?: number; applicationMax?: number };
    }
  >;
};
type Snapshot = Record<string, Record<string, Detail>>;

const [baselinePath, generatedPath = 'src/lib/generated', outputPath] = process.argv.slice(2);
if (!baselinePath || !outputPath) throw Error('Expected baseline, generated root and output paths');
const baseline = JSON.parse(await readFile(baselinePath, 'utf8')) as Snapshot;
const snapshot: Snapshot = {};
const summary: Record<string, object> = {};

for (const locale of ['en', 'zh-CN']) {
  const source = path.join(generatedPath, 'views', locale, 'details', 'enemies');
  const before = baseline[locale];
  const after: Record<string, Detail> = {};
  for (const file of (await readdir(source)).filter((name) => name.endsWith('.json'))) {
    const enemy = JSON.parse(await readFile(path.join(source, file), 'utf8')) as Enemy;
    for (const monster of enemy.monsters) {
      const active = new Set(monster.skillPhases.flatMap(({ skillIds }) => skillIds));
      for (const skill of monster.skills) {
        if (!active.has(skill.id)) continue;
        const key = [enemy.template.monsterTemplateId, monster.monsterId, skill.id].join(':');
        after[key] = skill.detail ?? {};
      }
    }
  }
  const keys = Object.keys(after).sort();
  if (JSON.stringify(Object.keys(before).sort()) !== JSON.stringify(keys))
    throw Error('Different visible binding inventories for ' + locale);
  const changes: Record<string, object> = {};
  const counts = {
    visibleBindings: keys.length,
    numericBindings: 0,
    statusBindings: 0,
    statusRecords: 0,
    checkedConditions: 0,
    periodicBindings: 0,
    attackComponentBindings: 0,
    removedRawLimits: 0,
    hiddenDefaultLayers: 0,
    hiddenEmptyGroups: 0
  };
  for (const key of keys) {
    const old = before[key];
    const detail = after[key];
    const effects = detail.statusEffects ?? [];
    const presented = buildEnemySkillFacts(detail).flatMap((fact) =>
      fact.kind === 'status-effect' ? [fact.effect] : []
    );
    const fields = [...new Set([...Object.keys(old), ...Object.keys(detail)])].filter(
      (field) =>
        JSON.stringify(old[field as keyof Detail]) !== JSON.stringify(detail[field as keyof Detail])
    );
    const periodic = effects.flatMap((effect) => effect.periodicDamage ?? []);
    const rawLimits = (old.statusEffects ?? []).reduce(
      (sum, effect) =>
        sum +
        Number(effect.layers?.definitionMax !== undefined) +
        Number(effect.layers?.applicationMax !== undefined),
      0
    );
    const defaults = effects.reduce(
      (sum, effect) =>
        sum + Object.values(effect.layers ?? {}).filter((value) => value === 1).length,
      0
    );
    counts.numericBindings += Number(Object.keys(detail).length > 0);
    counts.statusBindings += Number(effects.length > 0);
    counts.statusRecords += effects.length;
    counts.checkedConditions += effects.filter(
      (effect) => effect.condition?.kind === 'has-status'
    ).length;
    counts.periodicBindings += Number(periodic.length > 0);
    counts.attackComponentBindings += Number(
      periodic.some((tick) => 'completeness' in tick && tick.completeness === 'attack-component')
    );
    counts.removedRawLimits += rawLimits;
    counts.hiddenDefaultLayers += defaults;
    counts.hiddenEmptyGroups += effects.length - presented.length;
    if (fields.length || defaults || effects.length !== presented.length) {
      changes[key] = {
        fields,
        removedRawLimits: rawLimits,
        hiddenDefaultLayers: defaults,
        hiddenEmptyGroups: effects.length - presented.length
      };
    }
  }
  snapshot[locale] = after;
  summary[locale] = { counts, changes };
  console.log(locale, counts);
}
await writeFile(outputPath, JSON.stringify({ snapshot, summary }));
