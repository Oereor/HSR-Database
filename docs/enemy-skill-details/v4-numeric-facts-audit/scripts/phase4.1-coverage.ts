import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { buildEnemySkillDetails } from '../../../../scripts/data/enemy-skill-details.js';
import { assertEnemySkillNumericParity } from '../../../../scripts/data/enemy-skill-energy-audit.js';
import { readTable } from '../../../../scripts/data/raw.js';
import {
  buildEnemySkillFacts,
  groupEnemySkillFacts,
  presentEnemySkillResources
} from '../../../../src/lib/domain/enemy-skill-facts.js';
import type {
  Enemy,
  EnemySkillDetail,
  EnemySkillResourceFact,
  EnemyStatusEffect,
  EnemyStatusPeriodicDamage
} from '../../../../src/lib/domain/types.js';

type Tick = EnemyStatusPeriodicDamage & { completeness?: 'complete' | 'attack-component' };
type Effect = Omit<EnemyStatusEffect, 'periodicDamage'> & { periodicDamage?: Tick[] };
type Detail = Omit<EnemySkillDetail, 'statusEffects'> & { statusEffects?: Effect[] };
const locales = ['en', 'zh-CN'] as const;
type Snapshot = Record<(typeof locales)[number], Record<string, Detail>>;

const [mode, baselineFile, outputFile] = process.argv.slice(2);
if (!baselineFile || (mode !== 'capture' && (mode !== 'compare' || !outputFile)))
  throw Error('Use capture <snapshot> or compare <snapshot> <report>');
const generated = process.env.HSR_PHASE41_GENERATED_ROOT ?? 'src/lib/generated';
const manifest = JSON.parse(await readFile(path.join(generated, 'manifest.json'), 'utf8'));
if (manifest.schemaVersion !== (mode === 'capture' ? 85 : 86))
  throw Error('Expected Manifest 85 for capture or Manifest 86 for comparison');

const sources = await Promise.all(
  locales.map(async (locale) => {
    const folder = path.join(generated, 'views', locale, 'details', 'enemies');
    return Promise.all(
      (await readdir(folder))
        .filter((name) => name.endsWith('.json'))
        .sort()
        .map(async (name) => JSON.parse(await readFile(path.join(folder, name), 'utf8')) as Enemy)
    );
  })
);
assertEnemySkillNumericParity(sources[0], sources[1]);
const snapshot = Object.fromEntries(
  locales.map((locale, index) => [
    locale,
    Object.fromEntries(
      sources[index].flatMap((enemy) =>
        enemy.monsters.flatMap((monster) => {
          const visible = new Set(monster.skillPhases.flatMap(({ skillIds }) => skillIds));
          return monster.skills
            .filter(({ id }) => visible.has(id))
            .map(({ id, detail }) => [
              [enemy.template.monsterTemplateId, monster.monsterId, id].join(':'),
              detail ?? {}
            ]);
        })
      )
    )
  ])
) as Snapshot;

if (mode === 'capture') {
  await writeFile(baselineFile, JSON.stringify(snapshot));
} else {
  const baseline = JSON.parse(await readFile(baselineFile, 'utf8')) as Snapshot;
  const diagnostics = new Map<string, Record<string, number>>();
  const root = path.resolve(process.env.HSR_DATA_ROOT ?? '../TurnBasedGameData');
  const tables = Object.fromEntries(
    await Promise.all(
      ['MonsterConfig', 'MonsterSkillConfig', 'MonsterTemplateConfig', 'MonsterStatusConfig'].map(
        async (name) => [name, await readTable(root, name)] as const
      )
    )
  );
  const byMonster = new Map(
    tables.MonsterConfig.map((row) => [String(row.MonsterID), String(row.MonsterTemplateID)])
  );
  await buildEnemySkillDetails(
    root,
    tables,
    undefined,
    undefined,
    undefined,
    (monster, skill, reason) => {
      if (!reason.startsWith('modifier-periodic-') && !reason.startsWith('dot-trigger-')) return;
      const key = [byMonster.get(monster), monster, skill].join(':');
      if (!snapshot.en[key] && !snapshot['zh-CN'][key]) return;
      const reasons = diagnostics.get(key) ?? {};
      reasons[reason] = (reasons[reason] ?? 0) + 1;
      diagnostics.set(key, reasons);
    }
  );

  const allResources = (detail: Detail) => [
    ...(detail.resources ?? []),
    ...(detail.statusEffects ?? []).flatMap((effect) => effect.resources ?? [])
  ];
  const allTicks = (detail: Detail) =>
    (detail.statusEffects ?? []).flatMap((effect) => effect.periodicDamage ?? []);
  function comparableResources(list: EnemySkillResourceFact[] | undefined) {
    return (
      list
        ?.filter((fact) => fact.kind !== 'dot-trigger')
        .map((fact) => {
          const numeric = { ...fact };
          delete numeric.sharedOperation;
          delete numeric.alternativeGroup;
          return numeric;
        }) ?? []
    );
  }
  function nonPeriodicStatus(effect: Effect) {
    const values = { ...effect, resources: comparableResources(effect.resources) };
    delete values.periodicDamage;
    delete values.equivalentApplication;
    return values;
  }
  // Manifest 85's renderer hid repeated named resource-bearing status groups by value.
  function legacyResourceStatuses(detail: Detail) {
    const seen = new Set<string>();
    return (detail.statusEffects ?? []).filter((effect) => {
      if (!effect.resources?.length) return false;
      if (!effect.statusId) return true;
      const key = JSON.stringify([
        effect.statusId,
        effect.kind,
        effect.target,
        effect.selectionLimit,
        effect.condition,
        effect.alternative,
        effect.baseChance,
        effect.duration,
        effect.properties,
        effect.periodicDamage,
        effect.resources,
        Object.fromEntries(Object.entries(effect.layers ?? {}).filter(([, value]) => value !== 1))
      ]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  const changed: Record<string, object> = {};
  for (const locale of locales) {
    const old = baseline[locale];
    const current = snapshot[locale];
    if (!isDeepStrictEqual(Object.keys(old).sort(), Object.keys(current).sort()))
      throw Error('Visible inventory differs for ' + locale);
    const counts: Record<string, number> = {};
    const changes: Record<string, string[]> = {};
    const partialCases: Record<string, object> = {};
    const bump = (stat: string, amount = 1) => {
      counts[stat] = (counts[stat] ?? 0) + amount;
    };
    for (const [key, detail] of Object.entries(current)) {
      bump('bindings');
      const before = old[key];
      const beforeTicks = allTicks(before);
      const ticks = allTicks(detail);
      if (Object.keys(before).length) bump('baselineNumeric');
      if (Object.keys(detail).length) bump('numeric');
      if (beforeTicks.length) bump('baselinePeriodicBindings');
      if (ticks.length) bump('periodicBindings');
      if (allResources(detail).some((fact) => fact.kind === 'dot-trigger'))
        bump('dotTriggerBindings');
      const legacyPartial = beforeTicks.filter((tick) => tick.completeness === 'attack-component');
      if (legacyPartial.length) {
        bump('partialBaselineBindings');
        const reasons = diagnostics.get(key) ?? {};
        if (reasons['modifier-periodic-assumed-default-zero']) bump('partialWithDefaultZero');
        if (reasons['modifier-periodic-fixed-unknown']) bump('partialWithUnresolvedFixed');
        if (reasons['modifier-periodic-defence-unknown']) bump('partialWithUnresolvedDefence');
        const recovered = (before.statusEffects ?? []).reduce(
          (sum, effect, index) =>
            sum +
            (effect.periodicDamage ?? []).filter(
              (tick) =>
                tick.completeness === 'attack-component' &&
                detail.statusEffects?.[index]?.periodicDamage?.some(
                  (other) => other.element === tick.element && other.ratio === tick.ratio
                )
            ).length,
          0
        );
        bump('partialRecoveredRecords', recovered);
        bump('partialWithdrawnRecords', legacyPartial.length - recovered);
        if (recovered) bump('partialRecoveredBindings');
        if (recovered < legacyPartial.length) bump('partialWithdrawnBindings');
        partialCases[key] = {
          recovered,
          withdrawn: legacyPartial.length - recovered,
          reasons
        };
      }
      const groups = groupEnemySkillFacts(buildEnemySkillFacts(detail));
      const oldGroups = groupEnemySkillFacts(buildEnemySkillFacts(before));
      bump(
        'baselineDotSeparators',
        oldGroups.reduce(
          (sum, group) =>
            sum + (group.kind === 'hit-energy' && !group.compact ? group.facts.length - 1 : 0),
          0
        )
      );
      bump(
        'baselineGenericStatusLabels',
        (before.statusEffects ?? []).filter((effect) => effect.condition?.kind === 'conditional')
          .length
      );
      bump(
        'baselineGenericResourceLabels',
        (before.resources ?? []).filter((fact) => fact.condition?.kind === 'conditional').length +
          (before.statusEffects ?? []).flatMap((effect) =>
            (effect.resources ?? []).filter(
              (fact) =>
                fact.condition?.kind === 'conditional' &&
                !isDeepStrictEqual(effect.condition, fact.condition)
            )
          ).length
      );
      const status = groups.filter((group) => group.kind === 'status-effect');
      const shownStatusResources = status.flatMap(({ effect }) =>
        presentEnemySkillResources(effect.resources ?? []).map((reading) => ({ effect, reading }))
      );
      const oldStatusResources = legacyResourceStatuses(before).flatMap((effect) =>
        (effect.resources ?? []).map((fact) => ({ effect, fact }))
      );
      const oldResources = before.resources ?? [];
      if (allResources(before).length) bump('baselineResourceBindings');
      if (allResources(detail).length) bump('resourceBindings');
      bump('baselineResourceDisplayReadings', oldResources.length + oldStatusResources.length);
      bump(
        'baselineResourceTargetQualifiers',
        oldResources.filter(({ kind }) => kind !== 'skill-points').length +
          oldStatusResources.filter(
            ({ effect, fact }) => fact.kind !== 'skill-points' && fact.target !== effect.target
          ).length
      );
      const timingWasVisible = ({ trigger, kind }: EnemySkillResourceFact) =>
        trigger !== undefined &&
        trigger !== 'on-apply' &&
        !(kind === 'healing' && trigger === 'per-turn') &&
        kind !== 'protection';
      bump(
        'baselineResourceTimingQualifiers',
        oldResources.filter(timingWasVisible).length +
          oldStatusResources.filter(({ fact }) => timingWasVisible(fact)).length
      );
      bump(
        'statusResourceReadingsWithTiming',
        shownStatusResources.filter(({ reading }) => reading.timing !== undefined).length
      );
      bump(
        'displayedSpecificConditions',
        status.filter(({ showConditionName }) => showConditionName).length
      );
      bump(
        'mergedTargetReadings',
        shownStatusResources.filter(({ reading }) => reading.target === 'self-and-summons').length
      );
      const direct = groups.filter((group) => group.kind === 'resource').length;
      bump('resourceDisplayReadings', direct + shownStatusResources.length);
      bump('baselineResourceRecords', allResources(before).length);
      bump('resourceRecords', allResources(detail).length);
      bump(
        'equivalentStatusRoutes',
        (detail.statusEffects ?? []).length -
          new Set(
            (detail.statusEffects ?? []).map((effect) => effect.equivalentApplication ?? effect.key)
          ).size
      );
      if (ticks.some((tick) => tick.cap)) bump('cappedPeriodicBindings');
      if (ticks.some((tick) => tick.extra || tick.fixed)) bump('compoundOrFixedPeriodicBindings');
      const differs = (
        [
          'damage',
          'bounce',
          'hitEnergy',
          'energyChanges',
          'applications',
          'actionShifts',
          'healing'
        ] as const
      ).filter((field) => !isDeepStrictEqual(before[field], detail[field])) as string[];
      if (
        !isDeepStrictEqual(
          comparableResources(before.resources),
          comparableResources(detail.resources)
        )
      )
        differs.push('resources');
      if (
        !isDeepStrictEqual(
          (before.statusEffects ?? []).map(nonPeriodicStatus),
          (detail.statusEffects ?? []).map(nonPeriodicStatus)
        )
      )
        differs.push('statusEffects');
      if (differs.length) changes[key] = differs;
    }
    changed[locale] = { counts, changes, partialCases };
  }
  const reasons = new Map<string, { hits: number; bindings: number }>();
  for (const entries of diagnostics.values()) {
    for (const [reason, hits] of Object.entries(entries)) {
      const row = reasons.get(reason) ?? { hits: 0, bindings: 0 };
      row.hits += hits;
      row.bindings++;
      reasons.set(reason, row);
    }
  }
  const summary = Object.fromEntries(reasons);
  await writeFile(
    outputFile!,
    JSON.stringify(
      { manifest: manifest.schemaVersion, ...changed, diagnostics: summary },
      null,
      2
    ) + '\n'
  );
  console.log(
    JSON.stringify({ en: (changed.en as { counts: object }).counts, diagnostics: summary }, null, 2)
  );
}
