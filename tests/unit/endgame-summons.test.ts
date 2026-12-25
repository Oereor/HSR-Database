import { beforeAll, describe, expect, it, vi } from 'vitest';
import { buildEndgameDomain, type EndgameDomain } from '../../scripts/data/endgame.js';
import {
  createSummonTaskResolver,
  resolveSummonContext,
  summonConfigKeyHash,
  directSummonIds,
  selectSummonStats,
  type SummonTaskEvidence
} from '../../scripts/data/endgame-summons.js';
import { endgamePlacements, stagePlacements } from '../../scripts/data/endgame-occurrences.js';
import { resolveEndgameHpBase } from '../../scripts/data/enemy-stats.js';
import { canonicalDecimal } from '../../scripts/data/decimal.js';
import * as raw from '../../scripts/data/raw.js';
import { assertDataRoot } from '../../scripts/data/paths.js';
import { assertSummonArtifacts } from '../../scripts/data/validation/endgame-summons.js';
import type { EliteGroupTable, EndgameMode } from '../../src/lib/domain/endgame.js';
import { buildGroupView, presentedStageWaves } from '../../src/lib/domain/endgame-view.js';

const task = (changes: Partial<SummonTaskEvidence['tasks'][number]> = {}) => ({
  file: 'fixture.json',
  name: 'Spawn',
  inherited: [],
  unknownCreation: false,
  targetId: 2,
  ...changes
});

const regular = () => ['elite'] as const;
const actorElite = { id: 10, table: 'elite' } as const;

describe('Endgame summon policy', () => {
  it('preserves concrete declarations, deduplicates and diagnoses invalid and unverified self references', () => {
    const warn = vi.fn();
    expect(directSummonIds([3, 2, 3, 4, 1, 0], 1, { tasks: [] }, (id) => id <= 3, warn)).toEqual([
      3, 2
    ]);
    expect(warn.mock.calls).toEqual([
      ['invalid-summon-target', 4],
      ['unverified-summon-self-reference', 1],
      ['invalid-summon-target', 0]
    ]);
    expect(
      directSummonIds([1, 1], 1, { tasks: [task({ targetId: 1 })] }, () => true, warn)
    ).toEqual([1]);
  });

  it('handles constant, conflicting and dynamically bound elite overrides', () => {
    const resolve = (tasks: SummonTaskEvidence['tasks']) =>
      resolveSummonContext(1, 2, actorElite, { tasks }, regular);
    expect(resolve([task({ eliteOverride: 20 })])).toMatchObject({
      eliteSelection: 'task-override',
      eliteCandidates: [{ id: 20, table: 'elite', source: 'task-override' }]
    });
    expect(resolve([task({ eliteOverride: 20 }), task()])).toMatchObject({
      eliteSelection: 'compare-candidates',
      eliteCandidates: [
        { id: 20, table: 'elite', source: 'task-override' },
        { id: 10, table: 'elite', source: 'summoner-occurrence' }
      ]
    });
    expect(resolve([task({ targetId: undefined, eliteOverride: 20 })]).unresolved.get('hp')).toBe(
      'dynamic-summon-task'
    );
    expect(resolve([task({ eliteOverride: 'dynamic' })]).unresolved.size).toBe(3);
    expect(resolve([task({ unknownCreation: true })]).unresolved.size).toBe(3);
    expect(resolve([task({ inherited: ['hp'] })]).unresolved.size).toBe(1);
  });

  it('inherits the effective elite record and compares only groups supported by real tasks', () => {
    const inherited = resolveSummonContext(1, 2, actorElite, { tasks: [task()] }, regular);
    expect(inherited.eliteCandidates).toEqual([
      { id: 10, table: 'elite', source: 'summoner-occurrence' }
    ]);
    const policy = resolveSummonContext(
      1,
      2,
      actorElite,
      { tasks: [task(), task({ eliteOverride: 20 })] },
      regular
    );
    const unavailable = { status: 'unavailable' as const, reason: 'missing-base' as const };
    const candidate = (ratio: string) => ({
      hp: resolveEndgameHpBase({ Value: '2' }, { Value: '3' }, { Value: '4' }, { Value: ratio }),
      speed: unavailable,
      toughness: {
        internalStance: unavailable,
        display: unavailable,
        runtimeStatus: 'static' as const
      }
    });
    const different = selectSummonStats(policy, [candidate('1'), candidate('2')]);
    expect(different.hp).toEqual({ status: 'unresolved', reason: 'ambiguous-elite-context' });
    expect(different.speed).toEqual(unavailable);
    expect(different.toughness.display).toEqual(unavailable);
    expect(selectSummonStats(policy, [candidate('1'), candidate('1.0')]).hp.status).toBe(
      'configured'
    );
  });
  it('keeps both tables for a conflicting ID and distinguishes a missing row', () => {
    const resolve = (tables: EliteGroupTable[]) =>
      resolveSummonContext(
        1,
        2,
        { id: 10, table: 'infinite-elite' },
        { tasks: [task({ eliteOverride: 20 })] },
        () => tables
      );
    const ambiguous = resolve(['elite', 'infinite-elite']);
    expect(ambiguous.eliteCandidates).toEqual([
      { id: 20, table: 'elite', source: 'task-override' },
      { id: 20, table: 'infinite-elite', source: 'task-override' }
    ]);
    expect(ambiguous.contextDiagnostics).toEqual(['summon-elite-table-ambiguous']);
    const candidate = (ratio: string) => {
      const unavailable = { status: 'unavailable' as const, reason: 'missing-base' as const };
      return {
        hp: resolveEndgameHpBase({ Value: '2' }, { Value: '3' }, { Value: '4' }, { Value: ratio }),
        speed: unavailable,
        toughness: {
          internalStance: unavailable,
          display: unavailable,
          runtimeStatus: 'static' as const
        }
      };
    };
    expect(selectSummonStats(ambiguous, [candidate('1'), candidate('1.0')]).hp.status).toBe(
      'configured'
    );
    expect(selectSummonStats(ambiguous, [candidate('1'), candidate('2')]).hp).toEqual({
      status: 'unresolved',
      reason: 'ambiguous-elite-context'
    });
    expect(resolve(['infinite-elite']).eliteSelection).toBe('task-override');
    const missing = resolve([]);
    expect(missing.eliteCandidates).toEqual([{ id: 20, table: null, source: 'task-override' }]);
    expect(missing.contextDiagnostics).toEqual(['summon-elite-table-missing']);
    expect(selectSummonStats(missing, [undefined]).speed).toEqual({
      status: 'unavailable',
      reason: 'missing-elite-group'
    });
  });
});

const op = (kind: string, fields: Record<string, unknown> = {}) => ({
  $type: `RPG.GameCore.${kind}`,
  ...fields
});
const alias = (name: string) => op('TargetAlias', { Alias: name });
const fixed = (value: number) => ({ IsDynamic: false, FixedValue: { Value: String(value) } });
const readKey = (key: string) => ({
  IsDynamic: true,
  PostfixExpr: {
    OpCodes: 'AQAR',
    FixedValues: [],
    DynamicHashes: [Number(summonConfigKeyHash(key))]
  }
});

describe('Concrete summon binding', () => {
  it.each([
    [101, 201, 301, 401, 501],
    [1912, 2829, 3910, 4901, 5902]
  ])(
    'keeps ordered pool membership local to the tasks that can reach it (%s)',
    async (owner, first, second, conditional, later) => {
      const characterFile = 'Config/ConfigCharacter/Monster/Monster_Fixture_00_Config.json';
      const spawn = (MonsterID: ReturnType<typeof fixed> | ReturnType<typeof readKey>) =>
        op('SummonMonster', { SummonMonsterDataList: [{ MonsterID }] });
      const share = op('DefineHPSharedGroup', {
        MainTarget: alias('Caster'),
        SubTargets: alias('CasterSummonedMinions')
      });
      const source = {
        AbilityList: [
          {
            Name: 'Init',
            OnStart: [
              op('PredicateTaskList', {
                Predicate: op('ByCompareMonsterTemplateID', {
                  TargetType: alias('Caster'),
                  TargetMonsterTemplateID: fixed(owner)
                }),
                SuccessTaskList: [
                  spawn(readKey('LeadSlot')),
                  op('IncludeTaskListTemplate', {
                    Name: 'Pool',
                    DynamicValues: { Companion: fixed(second) }
                  })
                ],
                FailedTaskList: [spawn(fixed(later)), share]
              }),
              spawn(fixed(later))
            ]
          }
        ],
        GlobalTemplates: [
          {
            Name: 'Pool',
            TaskList: [
              spawn(readKey('Companion')),
              op('PredicateTaskList', {
                Predicate: op('RuntimeCondition'),
                SuccessTaskList: [spawn(fixed(conditional))]
              }),
              share
            ]
          }
        ]
      };
      const resolver = createSummonTaskResolver('node_modules', [], [], async (file) =>
        file === characterFile
          ? { AbilityList: ['Init'] }
          : file.endsWith('Fixture_00_Ability.json')
            ? source
            : undefined
      );
      const evidence = await resolver(
        {
          MonsterID: owner,
          MonsterTemplateID: owner,
          SummonIDList: [first, second, conditional, later],
          DynamicValues: [{ BFLIFKBEOPJ: 'LeadSlot', MNDFOPKBHKP: { Value: String(first) } }]
        },
        characterFile
      );
      const context = (id: number) =>
        resolveSummonContext(owner, id, actorElite, evidence, regular);
      expect(evidence.sharedGroups).toEqual([
        expect.objectContaining({ members: [first, second], possible: [conditional] })
      ]);
      expect(context(first).shared).toBe(true);
      expect(context(second).shared).toBe(true);
      expect(context(conditional).unresolved.get('hp')).toBe('unresolved-shared-membership');
      expect(context(later).unresolved.size).toBe(0);
    }
  );

  it.each([
    [901, 902, 903],
    [40003, 70004, 1200302]
  ])(
    'binds generic config references and limits effects per target (%s)',
    async (owner, first, second) => {
      const filePrefix = 'Config/ConfigCharacter/Monster/Monster_Fixture_00';
      const character = {
        CustomValues: { ChildSlot: 4 },
        AbilityList: ['Passive', 'MissingCosmetic'],
        SkillAbilityList: [{ Skill: 'SpawnSecond', AbilityList: ['Second'] }]
      };
      const source = {
        AbilityList: [
          {
            Name: 'Passive',
            OnStart: [
              op('AddModifier', { ModifierName: { Value: 'Start' }, TargetType: alias('Caster') }),
              op('TurnInsertAbility', { AbilityName: { Value: 'Passive' } })
            ]
          },
          {
            Name: 'Second',
            DynamicValues: {
              Floats: {
                [summonConfigKeyHash('SkillChild')]: {
                  ReadInfo: { Type: 'SkillParam', TriggerKey: 'SpawnSecond', Index: 0 }
                }
              }
            },
            OnStart: [
              op('SummonMonster', {
                SummonMonsterDataList: [{ MonsterID: readKey('SkillChild') }],
                OnMonsterCreate: [op('SetSpeed'), op('StanceDamage'), op('SetHP')]
              })
            ]
          }
        ],
        GlobalModifiers: {
          Start: {
            _CallbackList: [{ CallbackConfig: [op('IncludeTaskListTemplate', { Name: 'Local' })] }],
            TaskListTemplate: [
              { Name: 'Local', TaskList: [op('IncludeTaskListTemplate', { Name: 'Global' })] }
            ]
          }
        },
        GlobalTemplates: [
          {
            Name: 'Global',
            TaskList: [
              op('SummonMonster', {
                SummonMonsterDataList: [
                  { MonsterIDFromCustomValue: { Hash: summonConfigKeyHash('ChildSlot') } }
                ]
              }),
              op('IncludeTaskListTemplate', { Name: 'Local' })
            ]
          }
        ]
      };
      const load = vi.spyOn(raw, 'readRaw').mockImplementation(async (_root, path) => {
        if (path.endsWith('Fixture_00_Config.json')) return character as never;
        if (path.endsWith('Fixture_00_Ability.json')) return source as never;
        throw new Error('No fixture', { cause: { code: 'ENOENT' } });
      });
      try {
        const inspect = createSummonTaskResolver('node_modules', [
          { SkillID: 931, SkillTriggerKey: 'SpawnSecond', ParamList: [{ Value: String(first) }] }
        ]);
        const evidence = await inspect(
          {
            MonsterID: owner,
            SkillList: [931],
            SummonIDList: [first, second],
            CustomValues: [{ BFLIFKBEOPJ: 'ChildSlot', MNDFOPKBHKP: first }],
            OverrideSkillParams: [{ BOKJJKFCFME: 931, PBLPLDJKPEI: [{ Value: String(second) }] }]
          },
          `${filePrefix}_Config.json`
        );
        expect(evidence.tasks.map((entry) => [entry.name, entry.targetId])).toEqual([
          ['Global', first],
          ['Second', second]
        ]);
        expect(evidence.unboundAbilities).toContain('MissingCosmetic');
        expect(
          resolveSummonContext(owner, first, actorElite, evidence, regular).unresolved.size
        ).toBe(0);
        const blocked = resolveSummonContext(owner, second, actorElite, evidence, regular);
        expect([...blocked.unresolved]).toEqual([['speed', 'dynamic-summon-task']]);
        expect(blocked.shared).toBe(false);
      } finally {
        load.mockRestore();
      }
    }
  );

  it('recognizes target-only pools through exact selectors and preserves ambiguous membership', async () => {
    const concreteSelector = (id: number) =>
      op('TargetSequence', {
        Sequence: [
          alias('AllDarkTeam'),
          op('TargetFilter', {
            Predicate: op('ByCompareMonsterID', { TargetMonsterID: fixed(id) })
          })
        ]
      });
    const source = {
      GlobalTargetAlias: { PoolPrimary: concreteSelector(955), PoolMember: concreteSelector(962) },
      AbilityList: [
        {
          Name: 'Init',
          OnStart: [
            op('SummonMonster', {
              SummonMonsterDataList: [955, 962, 966].map((id) => ({ MonsterID: fixed(id) }))
            }),
            op('DefineHPSharedGroup', {
              MainTarget: alias('PoolPrimary'),
              SubTargets: alias('PoolMember')
            }),
            op('DefineHPSharedGroup', {
              MainTarget: alias('Caster'),
              SubTargets: alias('ParamEntityList')
            })
          ]
        }
      ]
    };
    const load = vi.spyOn(raw, 'readRaw').mockImplementation(async (_root, path) => {
      if (path.endsWith('Fixture_00_Config.json')) return { AbilityList: ['Init'] } as never;
      if (path.endsWith('Fixture_00_Ability.json')) return source as never;
      throw new Error('No fixture', { cause: { code: 'ENOENT' } });
    });
    try {
      const evidence = await createSummonTaskResolver('node_modules', [])(
        {
          MonsterID: 998,
          SummonIDList: [955, 962, 966]
        },
        'Config/ConfigCharacter/Monster/Monster_Fixture_00_Config.json'
      );
      expect(evidence.sharedGroups?.[0]).toMatchObject({ members: [955, 962], ownerMember: false });
      expect(resolveSummonContext(998, 962, actorElite, evidence, regular).shared).toBe(true);
      expect(
        resolveSummonContext(998, 966, actorElite, evidence, regular).unresolved.get('hp')
      ).toBe('unresolved-shared-membership');
    } finally {
      load.mockRestore();
    }
  });

  it('binds an explicit RetargetList filter without expanding the other candidates', async () => {
    const characterFile = 'Config/ConfigCharacter/Monster/Monster_Fixture_00_Config.json';
    const source = {
      AbilityList: [
        {
          Name: 'Init',
          OnStart: [
            op('SummonMonster', {
              SummonMonsterDataList: [52, 57].map((id) => ({ MonsterID: fixed(id) }))
            }),
            op('RetargetList', {
              TargetType: alias('AllDarkTeam'),
              Predicate: op('ByCompareMonsterID', {
                TargetType: alias('ParamEntity'),
                TargetMonsterID: fixed(52)
              }),
              TaskList: [
                op('DefineHPSharedGroup', {
                  MainTarget: alias('Caster'),
                  SubTargets: alias('ParamEntityList')
                })
              ]
            })
          ]
        }
      ]
    };
    const inspect = createSummonTaskResolver('node_modules', [], [], async (file) =>
      file === characterFile
        ? { AbilityList: ['Init'] }
        : file.endsWith('Fixture_00_Ability.json')
          ? source
          : undefined
    );
    const evidence = await inspect({ MonsterID: 50, SummonIDList: [52, 57] }, characterFile);
    expect(evidence.sharedGroups).toEqual([
      expect.objectContaining({ ownerMember: true, members: [52], possible: [] })
    ]);
    const independent = resolveSummonContext(50, 57, actorElite, evidence, regular);
    expect(independent.shared).toBe(false);
    expect(independent.unresolved.size).toBe(0);
  });
});

describe('Pinned Endgame summon data', () => {
  let domain: EndgameDomain;
  beforeAll(async () => {
    domain = await buildEndgameDomain(assertDataRoot());
  }, 120_000);

  function owner(groupId: number, stageId: number, monsterId: number) {
    const group = domain.datasets.moc.groups.find((entry) => entry.groupId === groupId)!;
    const stage = group.encounters
      .flatMap((entry) => entry.battles.flatMap((battle) => battle.stages))
      .find((entry) => entry.stageId === stageId)!;
    if (stage.waveModel.kind !== 'fixed') throw new Error('Unexpected wave model');
    return stage.waveModel.waves
      .flatMap((wave) => wave.enemies)
      .find((enemy) => enemy.monsterId === monsterId)!;
  }

  it('构建仅驻内存的中立结构、TextRef 与唯一 raw occurrence identity', async () => {
    const groups = Object.values(domain.datasets).flatMap((dataset) => [...dataset.groups]);
    const encounters = groups.flatMap((group) => group.encounters);
    const allOccurrences = encounters
      .flatMap((encounter) => encounter.battles)
      .flatMap((battle) => battle.stages)
      .flatMap((stage) => [...stagePlacements(stage)].map(({ enemy }) => enemy));
    expect(groups.every((group) => group.name === undefined)).toBe(true);
    expect(encounters.every((encounter) => encounter.name === undefined)).toBe(true);
    expect(allOccurrences.every((occurrence) => occurrence.name === undefined)).toBe(true);
    const identities = allOccurrences.map(({ occurrenceId }) => occurrenceId);
    expect(identities.every(Boolean)).toBe(true);
    expect(new Set(identities).size).toBe(identities.length);
    const turbulence = domain.datasets.moc.groups
      .find(({ groupId }) => groupId === 1034)
      ?.encounters.find(({ configId }) => configId === 5312)?.memoryTurbulence?.buff;
    expect(turbulence?.nameSource?.kind).toBe('direct');
    expect(turbulence?.descriptionSource?.kind).toBe('parameterized');
    expect(turbulence?.name).toBeUndefined();
    expect(turbulence?.description).toBeUndefined();
  });

  it('reconstructs the benchmark and the same concrete target in a different stage', () => {
    const group = domain.datasets.moc.groups.find((entry) => entry.groupId === 1036)!;
    const encounter = group.encounters.find((entry) => entry.configId === 5512)!;
    const stage = encounter.battles.find((entry) => entry.slot === 3)!.stages[0];
    expect(stage.stageId).toBe(30126123);
    if (stage.waveModel.kind !== 'fixed') throw new Error('Unexpected wave model');
    const wave = stage.waveModel.waves[1];
    expect(wave.enemies.map((enemy) => enemy.monsterId)).toEqual([4064010]);
    const target = wave.enemies[0].summonTargets![0];
    expect(target).toMatchObject({
      monsterId: 4062010,
      voracityLevel: 3,
      context: {
        level: 95,
        hardLevelGroup: 3,
        eliteCandidates: [{ id: 168, table: 'elite', source: 'summoner-occurrence' }],
        confidence: 'inferred'
      },
      hp: {
        status: 'configured',
        factors: {
          hpBase: '232.5',
          instanceRatio: '1',
          levelRatio: '375.4385',
          eliteRatio: '7.7',
          baseEncounterMaxHpPerBar: '672128.774625'
        }
      },
      speed: { configuredValue: '132.00' },
      toughness: { internalStance: { resolvedInternal: '90' }, display: { perBar: '30' } }
    });
    expect(target).not.toHaveProperty('summonTargets');
    const earlier = owner(1027, 30117122, 4064010).summonTargets![0];
    expect(earlier.monsterId).toBe(4062010);
    if (earlier.hp.status !== 'configured') throw new Error('Expected configured HP');
    expect(canonicalDecimal(earlier.hp.factors.baseEncounterMaxHpPerBar)).toBe('279326.244');
    const view = buildGroupView(group, [], new Map());
    const card = view.encounters
      .find((entry) => entry.id === '5512')!
      .battles.find((entry) => entry.slot === 3)!.stages[0].waves[1].enemies[0];
    expect(card.summonTargets?.[0].enemy).toMatchObject({
      hp: { roundedPerBar: '672,129' },
      speed: { rounded: '132' },
      toughness: { roundedPerBar: '30' }
    });
  });

  it('separates shared and inherited HP from other attributes and limits self-reference to one layer', () => {
    const shared = owner(1029, 30119111, 3004012).summonTargets!;
    expect(shared.map((entry) => entry.monsterId)).toEqual([3003031, 3003041, 3003051]);
    expect(
      shared.every((entry) => entry.hp.status === 'shared' && entry.speed.status === 'resolved')
    ).toBe(true);
    expect(owner(113, 30007211, 2022050).summonTargets?.[0]).toMatchObject({
      monsterId: 2022051,
      hp: { status: 'unresolved', reason: 'runtime-inheritance' },
      speed: { status: 'resolved' },
      toughness: { display: { status: 'resolved' } }
    });
    expect(owner(1011, 30101022, 8022010).summonTargets?.map((entry) => entry.monsterId)).toEqual([
      8022010
    ]);
    expect(owner(1026, 30116121, 100402016).summonTargets).toBeUndefined();
    expect(domain.audit.summons.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'unverified-summon-self-reference', ownerId: 100402016 })
    );
    expect(domain.audit.summary.modes.moc.occurrences).toBe(
      [...endgamePlacements(domain.datasets.moc)].length
    );
  });

  it('requires concrete shared-group membership and preserves separately declared variants', () => {
    const pollux = owner(1023, 30113121, 4014030).summonTargets!;
    expect(pollux.map(({ monsterId, hp }) => [monsterId, hp.status])).toEqual([
      [4012070, 'shared'],
      [4012071, 'shared']
    ]);
    const host = owner(1030, 30120121, 5014010).summonTargets!;
    const variants = host.filter(({ monsterId }) => [501203102, 501203103].includes(monsterId));
    expect(variants).toHaveLength(2);
    expect(new Set(variants.map(({ monsterTemplateId }) => monsterTemplateId)).size).toBe(1);
    expect(
      variants.every(
        ({ hp }) => hp.status === 'unresolved' && hp.reason === 'unresolved-shared-membership'
      )
    ).toBe(true);
  });

  function stageFor(mode: EndgameMode, groupId: number, encounter: string, stageId: number) {
    return domain.datasets[mode].groups
      .find((group) => group.groupId === groupId)!
      .encounters.find((entry) => entry.id === encounter)!
      .battles.flatMap((battle) => battle.stages)
      .find((stage) => stage.stageId === stageId)!;
  }

  it.each([
    [
      11,
      '1103:preliminary',
      30511013,
      305110131,
      4053020,
      4052020,
      'infinite-elite',
      370,
      '975896.064975',
      '158.40',
      '40'
    ],
    [
      1,
      '103:preliminary',
      30501013,
      305010132,
      4033030,
      403205002,
      'elite',
      342,
      '523736.7075',
      '204.60',
      '30'
    ],
    [
      11,
      '1104:normal',
      30511021,
      305110211,
      801503006,
      801204002,
      'infinite-elite',
      369,
      '1537099.844845250124',
      '220.44',
      '40'
    ],
    [
      11,
      '1104:hard',
      30511022,
      305110221,
      801503006,
      801204002,
      'elite',
      169,
      '7933418.3903600304',
      '250.5',
      '40'
    ]
  ] as const)(
    'uses the AA spawn group EliteGroup at %s / %s',
    (group, encounter, stageId, spawn, actor, id, table, eliteId, hp, speed, stance) => {
      const { waveModel } = stageFor('aa', group, encounter, stageId);
      if (waveModel.kind !== 'spawn-sequence') throw new Error('Expected spawn sequence');
      const target = waveModel.waves
        .flatMap((wave) => wave.monsterGroups)
        .find((row) => row.monsterGroupId === spawn)!
        .orderedEnemies.find(({ monsterId }) => monsterId === actor)!
        .summonTargets!.find(({ monsterId }) => monsterId === id)!;
      expect(target.context).toMatchObject({
        eliteContextSource: 'spawn-group',
        eliteCandidates: [{ id: eliteId, table, source: 'summoner-occurrence' }],
        confidence: 'inferred'
      });
      if (target.hp.status !== 'configured') throw new Error('Expected configured HP');
      expect(canonicalDecimal(target.hp.factors.baseEncounterMaxHpPerBar)).toBe(hp);
      expect(target.speed).toMatchObject({ configuredValue: speed });
      expect(target.toughness.display).toMatchObject({ perBar: stance });
      expect(target).not.toHaveProperty('summonTargets');
    }
  );

  it('reads the AS knight task template and the concrete Pollux shared group', () => {
    const knight = stageFor('as', 3022, '30224', 420584);
    const target = presentedStageWaves(knight)[0]
      .find(({ occurrence }) => occurrence.monsterId === 302401304)!
      .occurrence.summonTargets!.find(({ monsterId }) => monsterId === 3021032)!;
    expect(target.context).toMatchObject({
      level: 90,
      hardLevelGroup: 1,
      eliteContextSource: 'stage',
      eliteCandidates: [{ id: 173, table: 'elite', source: 'summoner-occurrence' }],
      evidence: expect.arrayContaining([
        expect.objectContaining({ name: 'Argenti_SummonAllMonsters' })
      ])
    });
    if (target.hp.status !== 'configured') throw new Error('Expected configured HP');
    expect(canonicalDecimal(target.hp.factors.baseEncounterMaxHpPerBar)).toBe('791918.20908');
    const pollux = stageFor('as', 3022, '30224', 420574);
    const owner = presentedStageWaves(pollux)[0].find(
      ({ occurrence }) => occurrence.monsterId === 401403604
    )!.occurrence;
    expect(
      owner.summonTargets!.map((entry) => [entry.monsterId, entry.hp.status, entry.speed.status])
    ).toEqual([
      [401207604, 'shared', 'resolved'],
      [401207704, 'shared', 'resolved']
    ]);
  });

  it('binds direct AA body parts while preserving missing Stance inputs', () => {
    for (const [encounter, stageId, hp, speed] of [
      ['904:normal', 30509021, '2817265.62375', '190.08'],
      ['904:hard', 30509022, '11269062.2625', '216']
    ] as const) {
      const stage = stageFor('aa', 9, encounter, stageId);
      const owner = [...stagePlacements(stage)].find(({ enemy }) => enemy.monsterId === 403501001);
      const parts = owner?.enemy.summonTargets?.filter(({ monsterId }) => monsterId !== 403502001);
      expect(parts?.map(({ monsterId }) => monsterId)).toEqual([403206001, 403207001]);
      for (const part of parts ?? []) {
        if (part.hp.status !== 'configured' || part.speed.status !== 'resolved')
          throw new Error(`Expected configured stats for ${part.monsterId}`);
        expect(canonicalDecimal(part.hp.factors.baseEncounterMaxHpPerBar)).toBe(hp);
        expect(canonicalDecimal(part.speed.configuredValue)).toBe(speed);
        expect(part.toughness.display).toEqual({ status: 'unavailable', reason: 'missing-base' });
      }
    }
  });

  it('reports mode coverage and stage-owned events without adding them to actor targets', () => {
    const { byMode, stageBattleEvents } = domain.audit.summons;
    for (const mode of ['aa', 'as'] as const) {
      const occurrences = [...endgamePlacements(domain.datasets[mode])].map(({ enemy }) => enemy);
      const candidates = occurrences.flatMap(({ monsterId, summonTargets }) =>
        (summonTargets ?? []).map((target) => `${monsterId}:${target.monsterId}`)
      );
      expect(candidates.length).toBeGreaterThan(0);
      expect(byMode[mode]).toMatchObject({
        presets: occurrences.length,
        declaredSummoners: occurrences.filter(({ mechanics }) => mechanics.summons.length > 0)
          .length,
        candidates: candidates.length,
        variantPairs: new Set(candidates).size
      });
    }
    expect(byMode.pf.candidates).toBe(0);
    expect(stageBattleEvents).toContainEqual(
      expect.objectContaining({
        mode: 'aa',
        stageId: 30511013,
        battleEventId: 30502,
        abilities: expect.arrayContaining(['BattleEventAbility_SummonMonsterInfinite'])
      })
    );
    expect(domain.audit.summons.diagnostics).toContainEqual(
      expect.objectContaining({
        mode: 'as',
        ownerId: 406401204,
        targetId: 406201005,
        code: 'summon-hp-unresolved-shared-membership'
      })
    );
  });

  it('retains 4.8 placements and keeps unverified shared summons unresolved', () => {
    const moc = stageFor('moc', 1038, '5712', 30128123);
    expect([...stagePlacements(moc)].length).toBeGreaterThan(0);

    const pf = stageFor('pf', 2029, '20294', 30327043);
    expect([...stagePlacements(pf)].find(({ enemy }) => enemy.monsterId === 5034014)).toMatchObject(
      { waveId: 303270433, position: 2, enemy: { monsterTemplateId: 5034014 } }
    );

    const as = stageFor('as', 3024, '30244', 420614);
    expect([...stagePlacements(as)].length).toBeGreaterThan(0);

    const aa = stageFor('aa', 12, '1204:hard', 30512022);
    const summoner = [...stagePlacements(aa)].find(({ enemy }) => enemy.monsterId === 503501202);
    expect(summoner?.enemy.summonTargets?.map(({ monsterId, hp }) => [monsterId, hp])).toEqual([
      [503202201, { status: 'unresolved', reason: 'unresolved-shared-membership' }],
      [503203201, { status: 'unresolved', reason: 'unresolved-shared-membership' }]
    ]);
  });

  it('binds the owner-created wolf event and leaves unresolved members in the audit', () => {
    const wolves = domain.datasets.aa.groups
      .flatMap((group) => group.encounters)
      .flatMap((encounter) => encounter.battles)
      .flatMap((slot) => slot.stages)
      .flatMap((stage) => presentedStageWaves(stage).flat())
      .find(({ occurrence }) => occurrence.monsterId === 2034010)?.occurrence.summonTargets;
    expect(wolves?.map((target) => [target.monsterId, target.hp.status])).toEqual([
      [203201003, 'configured'],
      [203202004, 'configured']
    ]);
    expect(wolves?.[0].context.evidence).toContainEqual(
      expect.objectContaining({
        name: 'BattleEventAbility_Monster_W2_LycanKing_00_SummonMonster'
      })
    );
    const shadow = stageFor('as', 3020, '30204', 420514);
    const target = presentedStageWaves(shadow)[0].find(
      ({ occurrence }) => occurrence.monsterId === 203501204
    )?.occurrence.summonTargets?.[0];
    expect(target).toMatchObject({
      monsterId: 2033022,
      hp: { status: 'unresolved', reason: 'unresolved-shared-membership' }
    });
    expect(domain.audit.summons.relationEvidence).toContainEqual(
      expect.objectContaining({
        mode: 'as',
        ownerId: 203501204,
        targetId: 2033022,
        sharedGroups: expect.arrayContaining([
          expect.objectContaining({
            selector: 'ParamEntityList',
            members: [],
            possible: [2033022]
          })
        ])
      })
    );
  });

  it('splits detail cards when only the summon stats differ and keeps preset aggregation', () => {
    const group = structuredClone(
      domain.datasets.moc.groups.find(({ groupId }) => groupId === 1036)!
    );
    const stage = group.encounters
      .find(({ id }) => id === '5512')!
      .battles.find(({ slot }) => slot === 3)!.stages[0];
    if (stage.waveModel.kind !== 'fixed') throw new Error('Unexpected wave model');
    const wave = stage.waveModel.waves[1];
    const second = structuredClone(wave.enemies[0]);
    second.summonTargets![0].hp = { status: 'shared' };
    wave.enemies.push(second);
    expect(presentedStageWaves(stage)[1].map(({ count }) => count)).toEqual([2]);
    const view = buildGroupView(group, [], new Map());
    const detail = view.encounters
      .find(({ id }) => id === '5512')!
      .battles.find(({ slot }) => slot === 3)!.stages[0].waves[1];
    expect(detail.enemies).toHaveLength(2);
    expect(detail.enemies[0].summonTargets?.[0].enemy.hp.roundedPerBar).toBe('672,129');
    expect(detail.enemies[1].summonTargets?.[0].enemy.hp.display).toBe('shared');
  });

  it('rejects recursive targets at the locale artifact boundary', () => {
    const group = structuredClone(
      domain.datasets.moc.groups.find(({ groupId }) => groupId === 1036)!
    );
    const dataset = { ...domain.datasets.moc, groups: [group] };
    for (const encounter of group.encounters)
      for (const battle of encounter.battles)
        for (const stage of battle.stages)
          if (stage.waveModel.kind === 'fixed')
            for (const wave of stage.waveModel.waves)
              for (const enemy of wave.enemies)
                for (const target of enemy.summonTargets ?? [])
                  target.name = String(target.monsterId);
    const nameFor = (target: { monsterId: number }) => String(target.monsterId);
    expect(() => assertSummonArtifacts(dataset, nameFor)).not.toThrow();
    const stage = group.encounters
      .find(({ id }) => id === '5512')!
      .battles.find(({ slot }) => slot === 3)!.stages[0];
    if (stage.waveModel.kind !== 'fixed') throw new Error('Unexpected wave model');
    Object.assign(stage.waveModel.waves[1].enemies[0].summonTargets![0], { summonTargets: [] });
    expect(() => assertSummonArtifacts(dataset, nameFor)).toThrow(/declaration order/);
  });
});
