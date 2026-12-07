import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { buildEnemySkillDetails } from '../../../../scripts/data/enemy-skill-details.js';
import type { ResourceAudit } from '../../../../scripts/data/enemy-skill-resources.js';
import { assertEnemySkillNumericParity } from '../../../../scripts/data/enemy-skill-energy-audit.js';
import { readTable } from '../../../../scripts/data/raw.js';
import { buildEnemySkillFacts } from '../../../../src/lib/domain/enemy-skill-facts.js';
import type { Enemy, EnemySkillDetail } from '../../../../src/lib/domain/types.js';

type Bindings = Record<string, EnemySkillDetail>;
type Outcome = Parameters<ResourceAudit>[1];
const locales = ['en', 'zh-CN'] as const;
const [mode, snapshotPath, reportPath] = process.argv.slice(2);
if (!snapshotPath || (mode !== 'capture' && (mode !== 'compare' || !reportPath)))
  throw Error('Use capture <snapshot> or compare <snapshot> <report>');

const generated = 'src/lib/generated';
const manifest = JSON.parse(await readFile(path.join(generated, 'manifest.json'), 'utf8'));
const snapshots = {} as Record<(typeof locales)[number], Bindings>;
const enemiesByLocale: Enemy[][] = [];
for (const locale of locales) {
  const dir = path.join(generated, 'views', locale, 'details', 'enemies');
  const rows = await Promise.all(
    (await readdir(dir))
      .filter((file) => file.endsWith('.json'))
      .sort()
      .map(async (file) => JSON.parse(await readFile(path.join(dir, file), 'utf8')) as Enemy)
  );
  enemiesByLocale.push(rows);
  snapshots[locale] = Object.fromEntries(
    rows.flatMap((enemy) =>
      enemy.monsters.flatMap((monster) => {
        const visible = new Set(monster.skillPhases.flatMap(({ skillIds }) => skillIds));
        return monster.skills
          .filter(({ id }) => visible.has(id))
          .map((skill) => [
            [enemy.template.monsterTemplateId, monster.monsterId, skill.id].join(':'),
            skill.detail ?? {}
          ]);
      })
    )
  );
}
assertEnemySkillNumericParity(enemiesByLocale[0], enemiesByLocale[1]);
if (mode === 'capture') {
  if (manifest.schemaVersion !== 84) throw Error('The baseline must be Manifest 84');
  await mkdir(path.dirname(snapshotPath), { recursive: true });
  await writeFile(snapshotPath, JSON.stringify(snapshots));
} else {
  if (manifest.schemaVersion !== 85) throw Error('Expected Phase 4 Manifest 85');
  const baseline = JSON.parse(await readFile(snapshotPath, 'utf8')) as typeof snapshots;
  const seen = new Map<string, Map<Outcome, Set<string>>>();
  const root = path.resolve(process.env.HSR_DATA_ROOT ?? '../TurnBasedGameData');
  const tables = Object.fromEntries(
    await Promise.all(
      ['MonsterConfig', 'MonsterSkillConfig', 'MonsterTemplateConfig', 'MonsterStatusConfig'].map(
        async (key) => [key, await readTable(root, key)] as const
      )
    )
  );
  const byMonster = new Map(
    tables.MonsterConfig.map((row) => [String(row.MonsterID), String(row.MonsterTemplateID)])
  );
  const observe = (monster: string, skill: string, operation: string, outcome: Outcome) => {
    const key = [byMonster.get(monster), monster, skill].join(':');
    if (!snapshots.en[key] && !snapshots['zh-CN'][key]) return;
    const outcomes = seen.get(operation) ?? new Map<Outcome, Set<string>>();
    const bindings = outcomes.get(outcome) ?? new Set();
    bindings.add(key);
    outcomes.set(outcome, bindings);
    seen.set(operation, outcomes);
  };
  await buildEnemySkillDetails(root, tables, undefined, undefined, undefined, undefined, observe);

  function legacyStatuses(detail: EnemySkillDetail) {
    return (detail.statusEffects ?? []).flatMap((effect) => {
      const status = { ...effect } as Partial<typeof effect>;
      delete status.resources;
      delete status.key;
      if (
        effect.resources?.length &&
        !effect.properties &&
        !effect.periodicDamage &&
        !effect.duration &&
        !effect.layers &&
        effect.baseChance === undefined
      )
        return [];
      return [status];
    });
  }
  function localeDiff(locale: (typeof locales)[number]) {
    const before = baseline[locale];
    const after = snapshots[locale];
    if (!isDeepStrictEqual(Object.keys(before).sort(), Object.keys(after).sort()))
      throw Error('The visible binding inventory changed for ' + locale);
    const counts: Record<string, number> = {};
    const changes: Record<string, string[]> = {};
    const addedByFact: Record<string, string[]> = {};
    const bump = (key: string) => {
      counts[key] = (counts[key] ?? 0) + 1;
    };
    for (const [key, detail] of Object.entries(after)) {
      const old = before[key];
      if (Object.keys(old).length) bump('beforeNumeric');
      if (Object.keys(detail).length) bump('afterNumeric');
      const fields = [
        ...new Set([...Object.keys(old), ...Object.keys(detail)])
      ] as (keyof EnemySkillDetail)[];
      const differing = fields.filter((field) =>
        field === 'statusEffects'
          ? !isDeepStrictEqual(legacyStatuses(old), legacyStatuses(detail))
          : !isDeepStrictEqual(old[field], detail[field])
      );
      if (differing.length) changes[key] = differing;
      const state = detail.statusEffects ?? [];
      counts.statusRecords = (counts.statusRecords ?? 0) + state.length;
      for (const effect of state) {
        if (effect.condition?.kind === 'has-status') bump('checkedStatusConditions');
        counts.hiddenDefaultLayers =
          (counts.hiddenDefaultLayers ?? 0) +
          Object.values(effect.layers ?? {}).filter((layer) => layer === 1).length;
      }
      const publicResources = [
        ...(detail.resources ?? []),
        ...state.flatMap((effect) => effect.resources ?? [])
      ];
      const visibleResources = buildEnemySkillFacts(detail).flatMap((fact) =>
        fact.kind === 'resource'
          ? [fact.fact]
          : fact.kind === 'status-effect'
            ? (fact.effect.resources ?? [])
            : []
      );
      if (publicResources.length) bump('resourceBinding');
      counts.filteredResourceFacts =
        (counts.filteredResourceFacts ?? 0) + publicResources.length - visibleResources.length;
      const names = new Set(
        publicResources.map((fact) =>
          'operation' in fact
            ? fact.kind + '/' + fact.operation
            : fact.kind === 'healing'
              ? fact.kind + '/' + fact.trigger
              : fact.kind
        )
      );
      for (const change of detail.energyChanges ?? [])
        if (change.kind === 'set') names.add('energy/set');
      for (const fact of names) (addedByFact[fact] ??= []).push(key);
    }
    return {
      counts,
      changes,
      addedByFact,
      published: Object.fromEntries(
        Object.entries(addedByFact).map(([fact, bindings]) => [fact, bindings.length])
      )
    };
  }
  const report = {
    manifest: manifest.schemaVersion,
    operations: Object.fromEntries(
      [...seen]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([operation, outcomes]) => [
          operation,
          Object.fromEntries([...outcomes].map(([outcome, bindings]) => [outcome, bindings.size]))
        ])
    ),
    en: localeDiff('en'),
    'zh-CN': localeDiff('zh-CN')
  };
  await mkdir(path.dirname(reportPath), { recursive: true });
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
  console.log(
    JSON.stringify(
      { operations: report.operations, counts: report.en.counts, published: report.en.published },
      null,
      2
    )
  );
}
