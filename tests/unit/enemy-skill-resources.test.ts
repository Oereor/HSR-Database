import { describe, expect, it } from 'vitest';
import { parseEnemySkillDetail } from '../../scripts/data/enemy-skill-semantics';
import { dynamicKeyHash } from '../../scripts/data/static-postfix';
import type { EnemyTaskRaw } from '../../scripts/data/enemy-skill-tasks';

const raw = (type: string, fields: EnemyTaskRaw = {}) => ({
  $type: 'RPG.GameCore.' + type,
  ...fields
});
const alias = (name: string) => raw('TargetAlias', { Alias: name });
const fixed = (value: string) => ({ IsDynamic: false, FixedValue: { Value: value } });
const field = (name: string) => ({
  IsDynamic: true,
  PostfixExpr: { OpCodes: 'AQAR', FixedValues: [], DynamicHashes: [dynamicKeyHash(name)] }
});
function parse(
  OnStart: EnemyTaskRaw[],
  Modifiers: Record<string, EnemyTaskRaw> = {},
  selection = 'EnemySelect'
) {
  return parseEnemySkillDetail({
    skillId: '1',
    triggerKey: 'Skill01',
    params: new Map(),
    character: {
      SkillList: [{ Name: 'Skill01', EntryAbility: 'Entry', TargetInfo: { TargetType: selection } }]
    },
    ability: { AbilityList: [{ Name: 'Entry', OnStart, Modifiers }] },
    statusesByModifier: new Map(),
    stanceBase: '120' as NonNullable<Parameters<typeof parseEnemySkillDetail>[0]['stanceBase']>
  });
}
const self = alias('Caster');
const owner = alias('ModifierOwnerEntity');
const primary = alias('AbilityTargetEntity');

describe('enemy skill resource operations', () => {
  it('converts static toughness only for enemies and rejects forced or unresolved losses', () => {
    const stance = (target: EnemyTaskRaw, value: unknown, options: EnemyTaskRaw = {}) =>
      raw('DamageStance', { DefenderTargetType: target, StanceValue: value, ...options });
    const result = parse([
      stance(self, fixed('45')),
      stance(alias('AllTeammate'), fixed('12')),
      stance(primary, fixed('45')),
      stance(self, fixed('99999'), { IgnoreMuteBreak: true }),
      stance(self, fixed('15'), { ForceStanceDamage: true }),
      stance(self, field('RemainingCount')),
      raw('ReduceStanceRatio', { TargetType: self, ReduceValue: fixed('0.5') }),
      raw('ReduceStanceRatio', {
        TargetType: self,
        ReduceValue: fixed('0.2'),
        RatioType: 'MaxStance'
      })
    ]);
    expect(result?.resources).toMatchObject([
      { kind: 'toughness', target: 'self', value: '15', unit: 'points' },
      { kind: 'toughness', target: 'other-enemies', value: '4', unit: 'points' },
      { kind: 'toughness', target: 'self', value: '0.2', unit: 'max-toughness-ratio' }
    ]);
    expect(parse([stance(primary, fixed('45'))], {}, 'FriendSelect')?.resources).toMatchObject([
      { target: 'primary', value: '15' }
    ]);
  });

  it('keeps absolute HP changes, current-HP loss and conditional max-HP loss separate', () => {
    const loss = (basis: string, floor?: unknown) =>
      raw('LoseHPByRatio', {
        TargetType: self,
        Ratio: fixed('0.8'),
        RatioType: basis,
        ...(floor === undefined ? {} : { Floor: floor })
      });
    const detail = parse([
      loss('CurrentHP', fixed('1')),
      raw('PredicateTaskList', { Predicate: raw('Unresolved'), SuccessTaskList: [loss('MaxHP')] }),
      raw('LoseHP', { TargetType: primary, DamageValue: fixed('30') }),
      raw('SetHP', { TargetType: primary, ModifyRatio: fixed('0.3') }),
      raw('SetHP', { TargetType: self, ModifyValue: fixed('1'), ShowText: false }),
      loss('CurrentHP', field('UnknownFloor'))
    ]);
    expect(detail?.resources).toMatchObject([
      {
        kind: 'hp',
        operation: 'lose',
        amount: { scaling: 'target-current-hp', ratio: '0.8' },
        floor: '1'
      },
      {
        kind: 'hp',
        operation: 'lose',
        amount: { scaling: 'target-max-hp', ratio: '0.8' },
        condition: { kind: 'conditional' }
      },
      { kind: 'hp', operation: 'lose', amount: { fixed: '30' }, target: 'primary' },
      { kind: 'hp', operation: 'set', amount: { scaling: 'target-max-hp', ratio: '0.3' } }
    ]);
    expect(detail?.damage).toBeUndefined();
    expect(detail?.healing).toBeUndefined();
  });

  it('binds the shield applier independently of its recipient and retains compound values', () => {
    const target = alias('AllTeammate');
    const apply = raw('AddModifier', {
      TargetType: target,
      ModifierName: { Value: 'Ward' },
      DynamicValues: { Coefficient: fixed('0.2') }
    });
    const shield = raw('InitShield', {
      TargetType: owner,
      FormulaType: 'ShieldByCasterDefence',
      ShieldValue: fixed('50'),
      ShieldPercentage: field('Coefficient')
    });
    const detail = parse([apply], {
      Ward: {
        DynamicValues: {
          Floats: { [dynamicKeyHash('Coefficient')]: { ReadInfo: { Type: 'None', Index: 0 } } }
        },
        _CallbackList: [
          {
            Event: 'OnCreate',
            CallbackConfig: [shield, { ...shield, ShieldValue: field('Missing') }]
          }
        ]
      }
    });
    expect(detail?.statusEffects?.[0]).toMatchObject({
      target: 'other-enemies',
      resources: [
        {
          kind: 'shield',
          target: 'other-enemies',
          amount: { scaling: 'caster-defence', ratio: '0.2', fixed: '50' },
          trigger: 'on-apply'
        }
      ]
    });
    expect(
      parse([raw('InitShield', { TargetType: self, ShieldValue: fixed('123') })])?.resources
    ).toMatchObject([{ kind: 'shield', amount: { fixed: '123' } }]);
  });

  it('retains ordinary skill point changes and scoped healing, ignoring opaque gauges', () => {
    const simple = (TargetType: EnemyTaskRaw, ModifyValue: unknown) =>
      raw('HealHP', { TargetType, FormulaType: 'HealByBaseValue', ModifyValue });
    const detail = parse(
      [
        simple(self, fixed('55')),
        raw('HealHP', {
          TargetType: self,
          FormulaType: 'HealByTargetLostHP',
          HealPercentage: fixed('0.25')
        }),
        raw('ModifyTeamBoostPoint', { ModifyFunction: 'Add', ModifyValue: fixed('-2') }),
        raw('ModifyTeamBoostPoint', { ModifyFunction: 'Set', ModifyValue: fixed('0') }),
        raw('StackBoostPointDirty', { DirtyCount: fixed('999') }),
        raw('ModifySpecialSP', { TargetType: self, ModifyValue: fixed('123') }),
        raw('AddModifier', {
          TargetType: self,
          ModifierName: { Value: 'Recover' },
          DynamicValues: { Heal: fixed('20') }
        })
      ],
      {
        Recover: {
          LifeStepMoment: 'ModifierPhase1End',
          DynamicValues: {
            Floats: { [dynamicKeyHash('Heal')]: { ReadInfo: { Type: 'None', Index: 0 } } }
          },
          _CallbackList: [
            { Event: 'OnCreate', CallbackConfig: [simple(owner, fixed('6'))] },
            {
              Event: 'OnPhase1',
              CallbackConfig: [simple(owner, field('Heal')), simple(owner, field('Runtime'))]
            },
            { Event: 'OnDestroy', CallbackConfig: [simple(owner, fixed('3'))] }
          ]
        }
      }
    );
    expect(detail?.healing).toMatchObject([
      { target: 'self', fixed: '55' },
      { target: 'self', scaling: 'target-lost-hp', ratio: '0.25' }
    ]);
    expect(detail?.resources).toMatchObject([
      { kind: 'skill-points', operation: 'reduction', value: '2' },
      { kind: 'skill-points', operation: 'set', value: '0' }
    ]);
    expect(detail?.statusEffects?.[0].resources).toMatchObject([
      { kind: 'healing', amount: { fixed: '6' }, trigger: 'on-apply' },
      { kind: 'healing', amount: { fixed: '20' }, trigger: 'per-turn' },
      { kind: 'healing', amount: { fixed: '3' }, trigger: 'on-expire' }
    ]);
  });
});
