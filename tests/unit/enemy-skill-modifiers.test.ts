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
