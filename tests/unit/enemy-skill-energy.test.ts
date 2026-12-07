import { describe, expect, it } from 'vitest';
import { parseDecimal } from '../../scripts/data/decimal';
import { effectiveSkillParams, resolveSkillValue } from '../../scripts/data/enemy-skill-params';
import { resolveEnemySkillEnergy } from '../../scripts/data/enemy-skill-energy';

const type = (name: string) => `RPG.GameCore.${name}`;
const fixed = (Value: string) => ({ IsDynamic: false, FixedValue: { Value } });
const negated = {
  IsDynamic: true,
  PostfixExpr: { OpCodes: 'AQAOEQ==', FixedValues: [], DynamicHashes: [17] }
};
const read = { 17: { ReadInfo: { Type: 'SkillParam', TriggerKey: 'Skill01', Index: 0 } } };
const config = (tasks: readonly unknown[]) => ({ OnStart: tasks });
const hit = (ratio: unknown = fixed('1'), split?: unknown, TargetType = 'AbilityTargetEntity') => ({
  $type: type('DamageByAttackProperty'),
  TargetType,
  AttackProperty: { AttackType: 'Normal', SPHitRatio: ratio, HitSplitRatio: split }
});
const loop = (MaxLoopCount: unknown, ...TaskList: unknown[]) => ({
  $type: type('LoopExecuteTaskList'),
  MaxLoopCount,
  TaskList
});
const predicate = (SuccessTaskList: unknown[], FailedTaskList: unknown[] = []) => ({
  $type: type('PredicateTaskList'),
  SuccessTaskList,
  FailedTaskList
});
const change = (fields: Record<string, unknown>, TargetType = 'AbilityTargetEntity') => ({
  $type: type('ModifySPNew'),
  TargetType,
  ...fields
});

function skill(
  tasks: unknown[],
  overrides: Partial<Parameters<typeof resolveEnemySkillEnergy>[0]> = {}
) {
  return resolveEnemySkillEnergy({
    entry: 'entry',
    declared: new Set(['entry']),
    target: 'EnemySelect',
    base: { Value: '10' },
    abilities: new Map([['entry', config(tasks)]]),
    resolve: (value) =>
      resolveSkillValue(value, new Map([['Skill01', [parseDecimal('0.2')]]]), read),
    ...overrides
  });
}

describe('enemy energy from task execution', () => {
  it('keeps exact products, rejects no weights for their sum, and adds repeated hits', () => {
    const part = hit(fixed('0.2'), fixed('0.2'), 'AllEnemy');
    const result = skill([hit(fixed('0.6'), fixed('0.6'), 'AllEnemy'), part, part]);
    expect(result.hitEnergy).toEqual({ kind: 'cast', rows: [{ target: 'all', value: '4.4' }] });
    expect(skill([hit(fixed('0.3'), fixed('0.2'))]).hitEnergy).toEqual({
      kind: 'cast',
      rows: [{ target: 'primary', value: '0.6' }]
    });
    expect(skill([loop(fixed('5'), hit(fixed('0.2')))]).hitEnergy).toEqual({
      kind: 'cast',
      rows: [{ target: 'primary', value: '10' }]
    });
  });

  it('retains blast roles independently and suppresses overlapping groups', () => {
    expect(
      skill([hit(), hit(fixed('0.5'), undefined, 'AbilityTargetAdjoinEntity')]).hitEnergy
    ).toEqual({
      kind: 'cast',
      rows: [
        { target: 'primary', value: '10' },
        { target: 'adjacent', value: '5' }
      ]
    });
    expect(skill([hit(), hit(fixed('1'), undefined, 'AllEnemy')]).hitEnergy).toBeUndefined();
  });

  it('publishes a differing initial hit and subsequent hits without assigning a cast total', () => {
    const selected = (ratio: string) => ({
      $type: type('Retarget'),
      TargetType: 'AllEnemy',
      ByRandom: true,
      MaxNumber: fixed('1'),
      TaskList: [hit(fixed(ratio), undefined, 'ParamEntity')]
    });
    expect(
      skill([loop(fixed('1'), selected('1')), loop(fixed('3'), selected('0.5'))]).hitEnergy
    ).toEqual({ kind: 'per-hit', initial: '10', subsequent: '5' });
  });

  it('tracks explicit zero, defaulted zero, non-hits and missing or invalid factors', () => {
    expect(skill([hit(fixed('0'))]).audit.hitStatus).toBe('zero-explicit');
    expect(skill([hit()], { base: undefined }).audit.hitStatus).toBe('zero-derived');
    expect(skill([hit(fixed('1'), undefined, 'AllTeammate')]).audit.hitStatus).toBe('no-effect');
    const missingRatio = hit();
    delete missingRatio.AttackProperty.SPHitRatio;
    expect(skill([hit(), missingRatio]).audit.hitReasons).toContain('ratio-missing');
    expect(skill([hit(), hit({ IsDynamic: true })]).audit.hitReasons).toContain('ratio-unresolved');
    expect(skill([hit(), hit(fixed('1'), { IsDynamic: true })]).audit.hitReasons).toContain(
      'split-unresolved'
    );
    expect(skill([hit()], { base: {} }).hitEnergy).toBeUndefined();
  });

  it('suppresses partial totals for conditions, indefinite loops and unsupported ownership', () => {
    expect(skill([hit(), predicate([hit()])]).hitEnergy).toBeUndefined();
    expect(skill([hit(), loop({ IsDynamic: true }, hit())]).audit.hitReasons).toContain(
      'loop-count'
    );
    expect(
      skill([loop(fixed('5'), hit(), predicate([{ $type: type('BreakLoop') }]))]).hitEnergy
    ).toBeUndefined();
    expect(
      skill([hit(), hit(fixed('1'), undefined, 'ModifierOwnerEntity')]).hitEnergy
    ).toBeUndefined();
    expect(
      skill([hit(), { ...hit(), OverrideAttacker: 'ParamEntity' }]).audit.hitReasons
    ).toContain('other-caster');
    expect(skill([predicate([hit()], [hit()])]).audit.hitStatus).toBe('complete');
  });

  it('uses template invocations with multiplicity and ignores unused definitions', () => {
    const include = { $type: type('IncludeTaskListTemplate'), Name: { Value: 'Strike' } };
    const entry = {
      OnStart: [include, include],
      TaskListTemplate: [
        { Name: 'Strike', TaskList: [hit(fixed('0.5'))] },
        { Name: 'Unused', TaskList: [hit(fixed('3'))] }
      ]
    };
    expect(skill([], { abilities: new Map([['entry', entry]]) }).hitEnergy).toEqual({
      kind: 'cast',
      rows: [{ target: 'primary', value: '10' }]
    });
    const self = {
      $type: type('TriggerAbility'),
      TargetType: 'Caster',
      AbilityName: { Value: 'entry' }
    };
    expect(skill([hit(), self]).audit.hitReasons).toContain('execution-path');
  });

  it('keeps independent recovery, reduction and hit energy separate', () => {
    const result = skill([
      hit(),
      change({ FixedAddValue: fixed('10') }),
      change({ FixedAddMaxSPRatio: negated }, 'AllLightTeamOnlyAddSPOnceForServant'),
      change({ FixedAddValue: fixed('-999') }),
      change({ SetValue: fixed('0') }),
      change({ SetMaxSPRatio: fixed('1') }),
      change({ SetValue: fixed('4') }, 'BattleEvent_60030'),
      change({ SetMaxSPRatio: fixed('1') }, 'Caster'),
      change({ SetValue: fixed('15'), AddValue: fixed('20') }),
      change({ FixedAddRatio: fixed('0.25') }),
      {
        $type: type('ModifySP'),
        ModifyFunction: 'Set',
        ModifyValue: fixed('50'),
        TargetType: 'AllEnemy'
      },
      change({ FixedAddValue: fixed('30') }, 'ParamEntity'),
      { $type: type('ModifySpecialSP'), TargetType: 'AllEnemy', AddValue: fixed('20') },
      {
        $type: type('ModifySP'),
        ModifyFunction: 'Add',
        ModifyValue: fixed('2'),
        TargetType: 'AllEnemy'
      }
    ]);
    expect(result.hitEnergy).toEqual({ kind: 'cast', rows: [{ target: 'primary', value: '10' }] });
    expect(result.energyChanges).toEqual([
      { kind: 'recovery', target: 'primary', unit: 'points', value: '10' },
      { kind: 'reduction', target: 'all', unit: 'max-energy-ratio', value: '0.2' },
      { kind: 'reduction', target: 'primary', unit: 'points', value: '999' },
      { kind: 'set', target: 'primary', unit: 'points', value: '0' },
      { kind: 'set', target: 'primary', unit: 'max-energy-ratio', value: '1' },
      { kind: 'set', target: 'all', unit: 'points', value: '50' },
      { kind: 'recovery', target: 'all', unit: 'points', value: '2' }
    ]);
    expect(result.audit.changeReasons).toEqual([
      'set-points',
      'target',
      'set-max-energy-ratio',
      'unsupported-operation'
    ]);
  });

  it('resolves a single negated parameter through the owning Monster override only', () => {
    const row = { SkillID: 1, ParamList: [{ Value: '5' }] };
    const params = (monster: object) => new Map([['Skill01', effectiveSkillParams(row, monster)]]);
    const variant = { OverrideSkillParams: [{ BOKJJKFCFME: 1, PBLPLDJKPEI: [{ Value: '15' }] }] };
    expect(resolveSkillValue(negated, params({}), read)).toBe('-5');
    expect(resolveSkillValue(negated, params(variant), read)).toBe('-15');
    for (const invalid of [
      { DynamicHashes: ['17'] },
      { DynamicHashes: [17, 19] },
      { FixedValues: [{ Value: '3' }] },
      { FixedValues: undefined },
      { OpCodes: 'AQAOFA==' }
    ]) {
      expect(
        resolveSkillValue(
          {
            ...negated,
            PostfixExpr: { ...negated.PostfixExpr, ...invalid }
          },
          params(variant),
          read
        )
      ).toBeUndefined();
    }
    expect(resolveSkillValue(negated, params(variant), {})).toBeUndefined();
    const entry = {
      ...config([change({ FixedAddValue: negated })]),
      DynamicValues: { Floats: read }
    };
    expect(skill([], { abilities: new Map([['entry', entry]]) }).energyChanges).toBeUndefined();
  });
});
