import { describe, expect, it } from 'vitest';
import { parseEnemySkillDetail } from '../../scripts/data/enemy-skill-semantics.js';
import { parseDecimal } from '../../scripts/data/decimal.js';
import {
  bindModifierArguments,
  scopedEnemyModifiers
} from '../../scripts/data/enemy-skill-modifiers.js';
import { dynamicKeyHash, evaluateStaticExpression } from '../../scripts/data/static-postfix.js';
import type { EnemyTaskRaw } from '../../scripts/data/enemy-skill-tasks.js';

const fixed = (value: number) => ({ IsDynamic: false, FixedValue: { Value: value } });
const alias = (Alias: string) => ({ Alias });
const op = ($type: string, fields: EnemyTaskRaw) => ({ $type: 'RPG.GameCore.' + $type, ...fields });

describe('enemy Modifier binding', () => {
  it('binds same-named definitions by lexical and resource scope', () => {
    const a = { Name: 'A', Modifiers: { Local: { LifeTime: 2 } } };
    const b = { Name: 'B' };
    const c = { Name: 'C' };
    const first = {
      file: 'a.json',
      config: { AbilityList: [a], GlobalModifiers: { EnterBattleRage: { mode: 'trigger' } } }
    };
    const second = {
      file: 'b.json',
      config: {
        AbilityList: [b],
        GlobalModifiers: {
          EnterBattleRage: { mode: 'insert' },
          Local: { LifeTime: 9 },
          Duplicated: {}
        }
      }
    };
    const third = {
      file: 'c.json',
      config: { AbilityList: [c], GlobalModifiers: { Unmounted: {} } }
    };
    const common = { file: 'common.json', config: { ModifierMap: { Duplicated: {}, Shared: {} } } };
    const lookup = scopedEnemyModifiers([first, second, third], [first, second], [common]);
    expect(lookup(a, 'Local')).toMatchObject({
      definition: { scope: 'ability', file: 'a.json', pointer: '/AbilityList/0/Modifiers/Local' }
    });
    expect(lookup(a, 'EnterBattleRage')).toMatchObject({
      definition: { raw: { mode: 'trigger' } }
    });
    expect(lookup(b, 'EnterBattleRage')).toMatchObject({ definition: { raw: { mode: 'insert' } } });
    expect(lookup(a, 'Duplicated')).toEqual({ reason: 'ambiguous' });
    expect(lookup(a, 'Unmounted')).toEqual({ reason: 'missing' });
    expect(lookup(a, 'Shared')).toMatchObject({ definition: { scope: 'common' } });
  });

  it('keeps default, explicit zero, explicit unknown, and other receiver scopes distinct', () => {
    const Hash = dynamicKeyHash('Input');
    const scoped = dynamicKeyHash('OtherScope');
    const definition = {
      scope: 'resource' as const,
      pointer: '/GlobalModifiers/Effect',
      raw: {
        DynamicValues: {
          Floats: {
            [Hash]: { ReadInfo: { Type: 'None' }, DefaultValue: fixed(2) },
            [scoped]: { ReadInfo: { Type: 'TargetProperty' } }
          }
        }
      }
    };
    const evaluate = (raw: unknown) => {
      const result = evaluateStaticExpression(raw, () => undefined);
      return 'value' in result ? result.value : undefined;
    };
    expect(bindModifierArguments(definition, {}, evaluate)(Hash)).toBe('2');
    expect(bindModifierArguments(definition, { Input: fixed(0) }, evaluate)(Hash)).toBe('0');
    expect(bindModifierArguments(definition, { Input: {} }, evaluate)(Hash)).toMatchObject({
      reason: 'modifier-argument-unknown'
    });
    expect(
      bindModifierArguments(definition, { OtherScope: fixed(4) }, evaluate)(scoped)
    ).toMatchObject({
      reason: 'modifier-argument-binding'
    });
  });
});

function statusDetail(
  config: EnemyTaskRaw,
  changes: EnemyTaskRaw = {},
  tail: EnemyTaskRaw[] = [],
  firstApplication = false
) {
  const apply = op('AddModifier', {
    ModifierName: { Value: 'Effect' },
    TargetType: alias('AbilityTargetEntity'),
    ...changes
  });
  const task = firstApplication
    ? op('PredicateTaskList', {
        Predicate: op('ByIsContainModifier', {
          ModifierName: { Value: 'Effect' },
          TargetType: alias('AbilityTargetEntity')
        }),
        FailedTaskList: [apply, ...tail]
      })
    : apply;
  return parseEnemySkillDetail({
    monsterId: '1',
    skillId: '2',
    triggerKey: 'Skill01',
    character: { SkillAbilityList: [{ Skill: 'Skill01', AbilityList: ['Attack'] }] },
    ability: {
      AbilityList: [
        {
          Name: 'Attack',
          Modifiers: { Effect: config },
          OnStart: [task, ...(firstApplication ? [] : tail)]
        }
      ]
    },
    statusesByModifier: new Map([['Effect', '1']]),
    params: new Map([['Skill01', [parseDecimal('3')]]])
  });
}

describe('enemy status application', () => {
  it('preserves channel, unit, sign, and separate layer quantities', () => {
    const cases = [
      ['AttackAddedRatio', 1, 'attack', 'ratio'],
      ['SpeedDelta', 3, 'speed', 'points'],
      ['SpeedAddedRatio', -1, 'speed', 'ratio'],
      ['AllDamageTypeAddedRatio', 1, 'damage-dealt', 'ratio'],
      ['AllDamageTypeTakenRatio', 1, 'damage-taken', 'ratio'],
      ['AllDamageReduce', 1, 'damage-reduction', 'ratio'],
      ['IceResistanceDelta', -1, 'resistance', 'ratio']
    ] as const;
    const config = {
      MaxLayer: 5,
      LayerAddWhenStack: fixed(2),
      LifeStepMoment: 'ModifierPhase1End',
      LifeTime: 4,
      _CallbackList: [
        {
          Event: 'OnStack',
          CallbackConfig: cases.map(([Property, value]) =>
            op('StackProperty', {
              Property,
              TargetType: alias('ModifierOwnerEntity'),
              PropertyValue: fixed(value)
            })
          )
        }
      ]
    };
    const [effect] = statusDetail(config, { Count: fixed(3) }, [], true)?.statusEffects ?? [];
    expect(effect.duration).toEqual({ turns: 4 });
    expect(effect.layers).toEqual({ initial: 3, max: 5, perStack: 2 });
    expect(effect.properties).toEqual(
      cases.map(([key, value, property, unit]) => ({
        property,
        unit,
        value: String(value),
        granularity: 'status',
        ...(key === 'IceResistanceDelta' ? { element: 'Ice' } : {})
      }))
    );
    expect(
      statusDetail(config, { Count: fixed(3) })?.statusEffects?.[0].layers?.initial
    ).toBeUndefined();
  });

  it('suppresses invalid, special-clock and immediately rewritten lifetimes', () => {
    const config = { LifeTime: 4, LifeStepMoment: 'ModifierPhase1End' };
    for (const LifeTime of [fixed(0), fixed(-1), {}])
      expect(statusDetail(config, { LifeTime })?.statusEffects).toBeUndefined();
    expect(statusDetail(config, { LifeTime: fixed(2) })?.statusEffects?.[0].duration).toEqual({
      turns: 2
    });
    expect(statusDetail({ ...config, TickInterval: fixed(1) })?.statusEffects).toBeUndefined();
    const write = op('SetModifierValue', {
      ValueType: 'LifeTime',
      ModifierName: { Value: 'Effect' },
      TargetType: alias('AbilityTargetEntity')
    });
    expect(statusDetail(config, {}, [write])?.statusEffects).toBeUndefined();
    expect(
      statusDetail({
        ...config,
        _CallbackList: [{ Event: 'OnDestroy', CallbackConfig: [write] }]
      })?.statusEffects?.[0].duration
    ).toEqual({ turns: 4 });
  });
});

describe('status condition ownership', () => {
  const guarded = (predicate: EnemyTaskRaw, retarget = false) => {
    const add = (turns: number) =>
      op('AddModifier', {
        ModifierName: { Value: 'Effect' },
        TargetType: alias(retarget ? 'ParamEntity' : 'AbilityTargetEntity'),
        LifeTime: fixed(turns)
      });
    const branch = op('PredicateTaskList', {
      Predicate: predicate,
      SuccessTaskList: [add(2)],
      FailedTaskList: [add(3)]
    });
    return parseEnemySkillDetail({
      skillId: '2',
      triggerKey: 'Skill01',
      character: { SkillAbilityList: [{ Skill: 'Skill01', AbilityList: ['Attack'] }] },
      ability: {
        AbilityList: [
          {
            Name: 'Attack',
            Modifiers: {
              First: {},
              Second: {},
              Unnamed: {},
              Effect: { LifeStepMoment: 'ModifierPhase1End' }
            },
            OnStart: retarget
              ? [op('Retarget', { TargetType: alias('AllEnemy'), TaskList: [branch] })]
              : [branch]
          }
        ]
      },
      params: new Map(),
      statusesByModifier: new Map([
        ['First', '1'],
        ['Second', '2'],
        ['Effect', '3']
      ])
    })?.statusEffects;
  };
  function presence(name: string, target: string, overrides = {}) {
    return op('ByIsContainModifier', {
      ModifierName: { Value: name },
      TargetType: alias(target),
      ...overrides
    });
  }
  it('preserves the checked status and branch polarity independent of the applied status', () => {
    for (const [name, id] of [
      ['First', '1'],
      ['Second', '2']
    ]) {
      const effects = guarded(presence(name, 'Caster'));
      expect(
        effects?.map(({ condition, statusId, duration }) => [condition, statusId, duration?.turns])
      ).toEqual(
        [false, true].map((negated, i) => [
          { kind: 'has-status', target: 'self', statusId: id, negated },
          '3',
          i + 2
        ])
      );
    }
    expect(
      guarded(op('ByNot', { Predicate: presence('First', 'Caster') }))?.[0].condition
    ).toMatchObject({ kind: 'has-status', negated: true });
    expect(guarded(presence('First', 'Caster', { Inverse: true }))?.[0].condition).toMatchObject({
      kind: 'has-status',
      negated: true
    });
  });
  it('uses the current selection and downgrades ambiguous checks', () => {
    expect(guarded(presence('First', 'ParamEntity'), true)?.[0]).toMatchObject({
      target: 'selected-players',
      condition: { kind: 'has-status', target: 'selected-players' }
    });
    for (const predicate of [
      presence('First', 'AbilityTargetEntity'),
      presence('First', 'AllEnemy'),
      presence('Unnamed', 'ParamEntity'),
      presence('Missing', 'ParamEntity'),
      presence('First', 'ParamEntity', { CasterFilter: alias('Caster') }),
      op('ByAnd', {
        PredicateList: [presence('First', 'ParamEntity'), presence('Second', 'ParamEntity')]
      })
    ]) {
      expect(guarded(predicate, true)?.map(({ condition }) => condition)).toEqual([
        { kind: 'conditional' },
        { kind: 'conditional' }
      ]);
    }
  });
});

describe('periodic modifier slots', () => {
  const layer = dynamicKeyHash('Layer');
  const flat = dynamicKeyHash('Flat');
  const read = (hash: number) => ({
    IsDynamic: true,
    PostfixExpr: { OpCodes: 'AQAR', FixedValues: [], DynamicHashes: [hash] }
  });
  const multiply = (hash: number) => ({
    IsDynamic: true,
    PostfixExpr: { OpCodes: 'AQABAQQR', FixedValues: [], DynamicHashes: [hash, layer] }
  });
  function tick({
    max = 3,
    application,
    fixedDefault,
    args = {},
    layerFixed = false,
    receiver = 'None'
  }: {
    max?: number;
    application?: unknown;
    fixedDefault?: unknown;
    args?: EnemyTaskRaw;
    layerFixed?: boolean;
    receiver?: string;
  }) {
    return statusDetail(
      {
        MaxLayer: max,
        LifeStepMoment: 'ModifierPhase1End',
        UseSnapshotEntity: true,
        DynamicValues: {
          Floats: {
            [flat]: {
              ReadInfo: { Type: receiver },
              ...(fixedDefault === undefined ? {} : { DefaultValue: fixedDefault })
            }
          }
        },
        _CallbackList: [
          {
            Event: 'OnPhase1',
            CallbackConfig: [
              op('SetDynamicValueByModifierValue', {
                ReadTargetType: alias('ModifierOwnerEntity'),
                ValueType: 'Layer',
                DynamicKey: 'Layer',
                Multiplier: fixed(1)
              }),
              op('DamageByAttackProperty', {
                TargetType: alias('ModifierOwnerEntity'),
                AttackProperty: {
                  AttackType: 'DOT',
                  DamageType: { DamageType: 'Wind' },
                  DamagePercentage: fixed(1),
                  DamageValue: layerFixed ? multiply(flat) : read(flat)
                }
              })
            ]
          }
        ]
      },
      { DynamicValues: args, ...(application === undefined ? {} : { MaxLayer: application }) }
    )?.statusEffects?.[0];
  }
  it('resolves declared and explicit fixed values without assuming a default for missing slots', () => {
    expect(tick({ args: { Flat: fixed(0) } })?.periodicDamage?.[0]).toMatchObject({
      ratio: '1',
      completeness: 'complete'
    });
    expect(tick({ fixedDefault: fixed(0) })?.periodicDamage?.[0].completeness).toBe('complete');
    expect(tick({ args: { Flat: fixed(4) } })?.periodicDamage?.[0]).toMatchObject({
      ratio: '1',
      fixed: '4',
      completeness: 'complete'
    });
    for (const options of [
      {},
      { args: { Flat: {} }, fixedDefault: fixed(0) },
      { args: { Flat: fixed(0) }, receiver: 'TargetProperty' }
    ])
      expect(tick(options)?.periodicDamage?.[0]).toMatchObject({
        completeness: 'attack-component'
      });
  });
  it('only collapses a mixed stack formula with a proven single-layer cap', () => {
    expect(
      tick({ max: 1, application: fixed(1), layerFixed: true, args: { Flat: fixed(2) } })
    ).toMatchObject({
      layers: { max: 1 },
      periodicDamage: [{ completeness: 'complete', fixed: '2', granularity: 'per-tick' }]
    });
    for (const application of [fixed(3), {}]) {
      const effect = tick({ max: 1, application, layerFixed: true, args: { Flat: fixed(2) } });
      expect(effect?.layers?.max).toBeUndefined();
      expect(effect?.periodicDamage?.[0]).toMatchObject({ completeness: 'attack-component' });
    }
  });
});
