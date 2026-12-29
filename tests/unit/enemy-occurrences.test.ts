import { syntheticGameLabels } from '../helpers/game-label-fixture';
import { describe, expect, it, vi } from 'vitest';
import { occurrenceLabelCheck } from '../../scripts/data/validation/enemy-occurrences';
import { buildEnemyOccurrenceShards } from '../../scripts/data/enemy-occurrences';
import { getLocaleProjectionPolicy } from '../../scripts/data/projection/policy';
import {
  ENDGAME_SCHEMA_VERSION,
  type DecimalString,
  type EndgameDatasetByMode,
  type EndgameStage,
  type EnemyOccurrence,
  type SummonedEnemyOccurrence
} from '../../src/lib/domain/endgame';
import {
  assertEnemyOccurrenceShard,
  enemyOccurrenceKey,
  type EnemyOccurrenceShard
} from '../../src/lib/domain/enemy-occurrences';
import { collectEndgameSearchOccurrences } from '../../src/lib/domain/search-index';

const decimal = (s: string) => s as DecimalString;
const one = decimal('1');
const missing = { status: 'unavailable', reason: 'missing-base' } as const;
const stats = {
  speed: missing,
  toughness: { internalStance: missing, display: missing, runtimeStatus: 'static' }
} as const;
function target(hp: SummonedEnemyOccurrence['hp']): SummonedEnemyOccurrence {
  return {
    monsterTemplateId: 2,
    monsterId: 21,
    hp,
    ...stats,
    context: {
      level: 80,
      source: 'summoner-occurrence',
      hardLevelGroup: 1,
      eliteContextSource: 'stage',
      eliteCandidates: [],
      eliteSelection: 'inherited',
      confidence: 'inferred'
    }
  };
}

function enemy(monsterId: number, summonTargets?: SummonedEnemyOccurrence[]): EnemyOccurrence {
  return {
    monsterId,
    monsterTemplateId: Math.floor(monsterId / 10),
    ...stats,
    hp: {
      hpBase: one,
      instanceRatio: one,
      levelRatio: one,
      eliteRatio: one,
      baseEncounterMaxHpPerBar: one,
      final: {
        status: 'resolved',
        maxHpPerBar: one,
        source: 'base-encounter',
        rounding: 'display-half-up'
      },
      phases: [one, decimal('2')].map((maxHp, i) => ({
        maxHp,
        phase: i + 1,
        ratio: { status: 'default', value: one }
      })),
      eliteGroupId: 1,
      eliteGroupTable: 'elite',
      eliteContextSource: 'stage',
      eliteContextConfidence: 'verified'
    },
    mechanics: {
      summons: summonTargets?.map((t) => t.monsterId) ?? [],
      sharedHp: false,
      restoresHp: false,
      locksHp: false,
      manipulatesHp: false,
      abilityReferences: [],
      effectiveTotalHpStatus: 'static'
    },
    summonTargets
  };
}

function fixture(enemies: EnemyOccurrence[]) {
  const schemaVersion = ENDGAME_SCHEMA_VERSION;
  const stage: EndgameStage = {
    stageId: 8,
    eventId: 3,
    level: 90,
    hardLevelGroup: 1,
    stageAbilities: [],
    previewMonsterIds: [],
    waveModel: { kind: 'fixed', waves: [{ wave: 2, enemies }] }
  };
  const encounter = {
    id: '101',
    configId: 101,
    variant: 'floor' as const,
    battles: [{ slot: 1, recommendedElements: [], stages: [stage] }]
  };
  const datasets: EndgameDatasetByMode = {
    moc: {
      mode: 'moc',
      schemaVersion,
      groups: [{ mode: 'moc', groupId: 9, encounters: [encounter] }]
    },
    pf: { mode: 'pf', schemaVersion, groups: [] },
    aa: { mode: 'aa', schemaVersion, groups: [] },
    as: { mode: 'as', schemaVersion, groups: [] }
  };
  return { datasets, stage, encounter };
}

function project(datasets: EndgameDatasetByMode, locale: 'zh-CN' | 'en' = 'zh-CN') {
  return buildEnemyOccurrenceShards({
    datasets,
    locale,
    presentation: getLocaleProjectionPolicy(locale, syntheticGameLabels(locale).endgameModes)
      .endgameView,
    enemies: ['1', '2', '3'].map((monsterTemplateId) => ({
      template: { monsterTemplateId, rank: 'rank' },
      monsters: ['1', '2', '3'].map((i) => ({
        monsterId: monsterTemplateId + i,
        name: locale + monsterTemplateId + i,
        weaknesses: []
      }))
    }))
  });
}

describe('reverse lookup by concrete MonsterID', () => {
  it('retains a merged direct card and both incoming relations in a single wave', () => {
    const host = enemy(11, [target({ status: 'shared' })]);
    const { datasets } = fixture([
      host,
      host,
      enemy(12, [target({ status: 'unresolved', reason: 'missing-base' })]),
      enemy(21),
      enemy(21),
      enemy(22)
    ]);
    const shards = project(datasets);
    const rows = shards[2].variants[21];
    expect(shards[3]).toBeUndefined();
    expect(Object.keys(shards[2].variants)).toEqual(['21', '22']);
    expect(shards[2].variants[22]).toHaveLength(1);
    expect(rows).toMatchObject([
      { kind: 'direct', level: 90, occurrence: { count: 2, hp: { display: 'phases' } } },
      {
        kind: 'summoned',
        level: 80,
        host: { monsterId: 11 },
        occurrence: { hp: { display: 'shared' } }
      },
      {
        kind: 'summoned',
        level: 80,
        host: { monsterId: 12 },
        occurrence: { hp: { display: 'plain' } }
      }
    ]);
    for (const { occurrence } of rows.slice(1)) {
      expect(occurrence.hp.exactPerBar).toBeUndefined();
      expect(occurrence.count).toBeUndefined();
      expect(occurrence.enemyHref).toBeUndefined();
    }
    expect(new Set(rows.map(enemyOccurrenceKey)).size).toBe(3);
    const search = collectEndgameSearchOccurrences(datasets);
    for (const row of rows)
      expect(search[row.order.card].reference).toMatchObject({
        locator: row.locator,
        order: row.order
      });
    const translated = project(datasets, 'en')[2].variants[21];
    expect(translated[0].occurrence.name).not.toBe(rows[0].occurrence.name);
    expect(translated.map(enemyOccurrenceKey)).toEqual(rows.map(enemyOccurrenceKey));
    expect(translated.map((r) => r.occurrence.hp)).toEqual(rows.map((r) => r.occurrence.hp));
  });

  it('never converts spawn sequences to fixed counts or expands declarations in PF', () => {
    const { datasets, stage, encounter } = fixture([]);
    datasets.moc.groups = [];
    const spawn = (unit: EnemyOccurrence): EndgameStage => ({
      ...stage,
      waveModel: {
        kind: 'spawn-sequence',
        waveGroupId: 12,
        waves: [
          {
            waveId: 78,
            monsterGroups: [1, 2].map((monsterGroupId) => ({
              monsterGroupId,
              orderedEnemies: [unit]
            })),
            params: []
          }
        ]
      }
    });
    const declared = enemy(11);
    declared.mechanics.summons = [21];
    datasets.pf.groups = [
      {
        mode: 'pf',
        groupId: 1,
        battleWillMechanics: [],
        encounters: [
          {
            ...encounter,
            battles: [{ slot: 1, recommendedElements: [], stages: [spawn(declared)] }]
          }
        ]
      }
    ];
    datasets.aa.groups = [
      {
        mode: 'aa',
        groupId: 1,
        encounters: [
          {
            ...encounter,
            traits: [],
            battles: [
              {
                slot: 1,
                recommendedElements: [],
                stages: [spawn(enemy(11, [target({ status: 'shared' })]))]
              }
            ]
          }
        ]
      }
    ];
    const shards = project(datasets);
    expect(shards[1].variants[11].map((r) => [r.locator.mode, r.occurrence.count])).toEqual([
      ['pf', undefined],
      ['aa', undefined]
    ]);
    expect(shards[2].variants[21]).toMatchObject([
      {
        kind: 'summoned',
        locator: { mode: 'aa', wave: { kind: 'spawn-sequence', infiniteWaveId: 78 } }
      }
    ]);
  });

  it('orders known schedules before unknown groups and breaks ties using descending IDs', () => {
    const { datasets, encounter } = fixture([enemy(11)]);
    datasets.moc.groups = [undefined, '2026-05-01', '2026-05-01', undefined, '2026-01-01'].map(
      (date, i) => ({
        mode: 'moc',
        groupId: i + 1,
        encounters: [encounter],
        schedule: date ? { begin: date + ' 00:00:00', end: date + ' 01:00:00' } : undefined
      })
    );
    expect(project(datasets)[1].variants[11].map((r) => r.locator.groupId)).toEqual([
      3, 2, 5, 4, 1
    ]);
  });

  it('rejects unresolved variants, duplicate targets and ambiguous host contexts', () => {
    expect(() => project(fixture([enemy(29)]).datasets)).toThrow(/29/);
    const shared = target({ status: 'shared' });
    expect(() => project(fixture([enemy(11, [shared, shared])]).datasets)).toThrow(/Duplicate/);
    const changed = structuredClone(shared);
    changed.context.hardLevelGroup++;
    expect(() => project(fixture([enemy(11, [shared]), enemy(11, [changed])]).datasets)).toThrow(
      /Duplicate/
    );
    expect(project(fixture([]).datasets)).toEqual({});
  });

  it('invalidates cached labels independently of upstream game data', () => {
    const { datasets } = fixture([enemy(11)]);
    const shard = project(datasets)[1];
    const check = (gameLabels = syntheticGameLabels('zh-CN')) => {
      const labels = occurrenceLabelCheck();
      labels.onArtifact('views/zh-CN/enemy-occurrences/1', shard);
      labels.onArtifact('views/zh-CN/endgame/moc.json', datasets.moc);
      labels.onArtifact('views/zh-CN/catalogs/game-labels.json', gameLabels);
      return labels.matches();
    };
    expect(check()).toBe(true);
    const changed = syntheticGameLabels('zh-CN');
    changed.endgameModes.moc = 'changed mode label';
    expect(check(changed)).toBe(false);
    shard.encounters['moc:9']['101'].label += ' stale';
    expect(check()).toBe(false);
  });

  it('checks the complete shard before a second variant can use it', () => {
    const initial = project(
      fixture([enemy(11, [target({ status: 'shared' })]), enemy(22)]).datasets
    )[2];
    const validate = (value: unknown) =>
      assertEnemyOccurrenceShard(value, 'zh-CN', '2', ['21', '22']);
    validate(initial);
    const mutations: Partial<EnemyOccurrenceShard>[] = [
      { locale: 'en' },
      { templateId: '1' },
      { periods: {} },
      { encounters: {} },
      { variants: { 21: initial.variants[21] } }
    ];
    for (const patch of [...mutations, { schemaVersion: 0 }])
      expect(() => validate({ ...initial, ...patch })).toThrow();
    for (const patch of [
      { host: { monsterId: 11 } },
      { occurrence: { ...initial.variants[22][0].occurrence, portraitUrl: 42 } }
    ]) {
      const invalid = structuredClone(initial);
      Object.assign(invalid.variants[22][0], patch);
      expect(() => validate(invalid)).toThrow(/22/);
    }
    const relation = initial.variants[21][0];
    if (relation.kind !== 'summoned') throw new Error('expected summoned relation');
    relation.host.monsterId = 12;
    expect(() => validate(initial)).toThrow(/21/);
  });
});

describe('enemy occurrence cache', () => {
  it('coalesces requests, evicts invalid shards and isolates revisions and languages', async () => {
    const { loadEnemyOccurrences } = await import('../../src/lib/client/enemy-occurrences');
    const { datasets } = fixture([enemy(11), enemy(12)]);
    const shard = project(datasets)[1];
    const input = {
      locale: 'zh-CN',
      templateId: '1',
      monsterIds: ['11', '12'],
      revision: 'one'
    } as const;
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    try {
      for (const patch of [
        { revision: 'stale' },
        { locale: 'en' },
        { templateId: '3' },
        { encounters: {} },
        { schemaVersion: 2 }
      ]) {
        fetcher.mockResolvedValueOnce(Response.json({ ...shard, revision: 'one', ...patch }));
        await expect(loadEnemyOccurrences(input)).rejects.toThrow();
      }
      fetcher.mockResolvedValueOnce(Response.json({ ...shard, revision: 'one' }));
      const first = loadEnemyOccurrences(input);
      expect(loadEnemyOccurrences(input)).toBe(first);
      await expect(first).resolves.toMatchObject(shard);
      expect(loadEnemyOccurrences(input)).toBe(first);
      fetcher.mockResolvedValueOnce(Response.json({ ...shard, revision: 'two' }));
      await loadEnemyOccurrences({ ...input, revision: 'two' });
      fetcher.mockResolvedValueOnce(
        Response.json({ ...project(datasets, 'en')[1], revision: 'one' })
      );
      await loadEnemyOccurrences({ ...input, locale: 'en' });
      expect(fetcher).toHaveBeenCalledTimes(8);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
