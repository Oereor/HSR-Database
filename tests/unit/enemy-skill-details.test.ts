import { beforeAll, describe, expect, it } from 'vitest';
import { assertDataRoot } from '../../scripts/data/paths';
import { readRaw, readTable } from '../../scripts/data/raw';
import type { EnemyTaskRaw } from '../../scripts/data/enemy-skill-tasks';
import {
  canonicalDecimal,
  decimalEquals,
  multiplyDecimals,
  parseDecimal
} from '../../scripts/data/decimal';
import { buildEnemySkillDetails } from '../../scripts/data/enemy-skill-details';
import { parseEnemySkillDetail } from '../../scripts/data/enemy-skill-semantics';
import { normalizeEnemySkillMultipliers } from '../../scripts/data/enemy-skill-damage';
import {
  effectiveSkillParams,
  normalizedActionShift,
  resolveSkillValue
} from '../../scripts/data/enemy-skill-params';
import type { EnemySkillDetailDomain } from '../../src/lib/domain/neutral';

describe('enemy skill parameter foundation', () => {
  it('overlays only supplied positions and resolves direct DynamicValue reads', () => {
    const params = effectiveSkillParams(
      { SkillID: 1, ParamList: [{ Value: '4' }, { Value: '180' }, { Value: '0' }] },
      {
        OverrideSkillParams: [{ BOKJJKFCFME: 1, PBLPLDJKPEI: [{ Value: '3.6' }] }]
      }
    );
    expect(params).toEqual(['3.6', '180', '0']);
    expect(
      resolveSkillValue(
        { IsDynamic: true, PostfixExpr: { OpCodes: 'AQAR', FixedValues: [], DynamicHashes: [-1] } },
        new Map([['Skill01', params]]),
        { '-1': { ReadInfo: { Type: 'SkillParam', TriggerKey: 'Skill01', Index: 0 } } }
      )
    ).toBe('3.6');
  });

  it('normalizes action direction and refuses unsupported expressions', () => {
    expect(normalizedActionShift(parseDecimal('0.5'))).toEqual({ kind: 'delay', ratio: '0.5' });
    expect(normalizedActionShift(parseDecimal('-1'))).toEqual({ kind: 'advance', ratio: '1' });
    expect(
      resolveSkillValue(
        { IsDynamic: true, PostfixExpr: { OpCodes: 'unknown', DynamicHashes: [1] } },
        new Map(),
        {}
      )
    ).toBeUndefined();
  });

  it('multiplies only the verified dynamic-first SkillParam and fixed-value shape', () => {
    const expression = (factor: string, opCodes = 'AQAAAAQR') => ({
      IsDynamic: true,
      PostfixExpr: {
        OpCodes: opCodes,
        FixedValues: [{ Value: factor }],
        DynamicHashes: [-1126825319]
      }
    });
    const params = new Map([['Skill01', [parseDecimal('2.5')]]]);
    const floats = {
      '-1126825319': { ReadInfo: { Type: 'SkillParam', TriggerKey: 'Skill01', Index: 0 } }
    };
    expect(resolveSkillValue(expression('0.5'), params, floats)).toBe('1.25');
    expect(resolveSkillValue(expression('0.125'), params, floats)).toBe('0.3125');
    expect(
      decimalEquals(resolveSkillValue(expression('0'), params, floats)!, parseDecimal('0'))
    ).toBe(true);

    const overridden = effectiveSkillParams(
      { SkillID: 1, ParamList: [{ Value: '2.5' }] },
      { OverrideSkillParams: [{ BOKJJKFCFME: 1, PBLPLDJKPEI: [{ Value: '3.2' }] }] }
    );
    expect(resolveSkillValue(expression('0.5'), new Map([['Skill01', overridden]]), floats)).toBe(
      '1.60'
    );

    expect(resolveSkillValue(expression('0.5', 'AAABAAQR'), params, floats)).toBe('1.25');
    expect(
      resolveSkillValue(
        {
          ...expression('0.5'),
          PostfixExpr: { ...expression('0.5').PostfixExpr, DynamicHashes: [1, 2] }
        },
        params,
        floats
      )
    ).toBeUndefined();
    expect(
      resolveSkillValue(
        {
          ...expression('0.5'),
          PostfixExpr: { ...expression('0.5').PostfixExpr, NestedExpr: {} }
        },
        params,
        floats
      )
    ).toBeUndefined();
    expect(
      resolveSkillValue(
        {
          ...expression('0.5'),
          PostfixExpr: {
            ...expression('0.5').PostfixExpr,
            FixedValues: [{ Value: '0.5' }, { Value: '2' }]
          }
        },
        params,
        floats
      )
    ).toBeUndefined();
    expect(
      resolveSkillValue(expression('0.5'), params, {
        '-1126825319': { ReadInfo: { Type: 'DynamicValue', TriggerKey: 'Skill01', Index: 0 } }
      })
    ).toBeUndefined();
    expect(
      resolveSkillValue(expression('0.5'), params, {
        '-1126825319': { ReadInfo: { Type: 'SkillParam', TriggerKey: 'Missing', Index: 0 } }
      })
    ).toBeUndefined();
  });

  it.each([-1, 0.5, 1, Number.MAX_SAFE_INTEGER + 1])(
    'rejects invalid/out-of-range SkillParam index %s',
    (index) => {
      expect(
        resolveSkillValue(
          {
            IsDynamic: true,
            PostfixExpr: { OpCodes: 'AQAR', FixedValues: [], DynamicHashes: [7] }
          },
          new Map([['Skill01', [parseDecimal('2')]]]),
          { '7': { ReadInfo: { Type: 'SkillParam', TriggerKey: 'Skill01', Index: index } } }
        )
      ).toBeUndefined();
    }
  );

  it('retains a configured 1.2 chance with or without status identity', () => {
    const source = {
      skillId: '1',
      triggerKey: 'Skill01',
      params: new Map(),
      character: {
        SkillAbilityList: [{ Skill: 'Skill01', AbilityList: ['Apply'] }],
        DynamicValues: { Floats: {} }
      },
      ability: {
        AbilityList: [
          {
            Name: 'Apply',
            OnStart: [
              {
                $type: 'RPG.GameCore.AddModifier',
                TargetType: { Alias: 'AbilityTargetEntity' },
                ModifierName: { Value: 'Mapped' },
                Chance: { IsDynamic: false, FixedValue: { Value: '1.2' } }
              }
            ]
          }
        ]
      },
      statusesByModifier: new Map([['Mapped', 'status-1']])
    };
    expect(parseEnemySkillDetail(source)?.applications).toEqual([
      { statusId: 'status-1', target: 'primary', baseChance: '1.2' }
    ]);
    expect(
      parseEnemySkillDetail({ ...source, statusesByModifier: new Map() })?.applications
    ).toEqual([{ target: 'primary', baseChance: '1.2' }]);
    expect(
      parseEnemySkillDetail({
        ...source,
        ability: {
          AbilityList: [
            {
              Name: 'Apply',
              OnStart: [{ ...source.ability.AbilityList[0].OnStart[0], Chance: undefined }]
            }
          ]
        }
      })
    ).toBeUndefined();
    expect(
      parseEnemySkillDetail({
        ...source,
        ability: {
          AbilityList: [
            {
              Name: 'Apply',
              OnStart: [
                {
                  ...source.ability.AbilityList[0].OnStart[0],
                  TargetType: { Alias: 'Caster' }
                }
              ]
            }
          ]
        }
      })?.applications
    ).toEqual([{ statusId: 'status-1', baseChance: '1.2' }]);
    expect(
      parseEnemySkillDetail({
        ...source,
        ability: {
          AbilityList: [
            {
              Name: 'Apply',
              OnStart: [
                source.ability.AbilityList[0].OnStart[0],
                { ...source.ability.AbilityList[0].OnStart[0], Chance: undefined }
              ]
            }
          ]
        }
      })?.applications
    ).toEqual([{ statusId: 'status-1', target: 'primary', baseChance: '1.2' }]);
  });
});

describe('base chance application identity', () => {
  const add = (modifier: string, chance: unknown, target = 'AbilityTargetEntity') => ({
    $type: 'RPG.GameCore.AddModifier',
    TargetType: { Alias: target },
    ModifierName: { Value: modifier },
    Chance: chance
  });
  const fixed = (value: string) => ({ IsDynamic: false, FixedValue: { Value: value } });
  const parse = (tasks: unknown[], statuses: [string, string][] = []) =>
    parseEnemySkillDetail({
      skillId: 'synthetic',
      triggerKey: 'Skill01',
      params: new Map(),
      character: {
        SkillAbilityList: [{ Skill: 'Skill01', AbilityList: ['Apply'] }],
        DynamicValues: { Floats: {} }
      },
      ability: { AbilityList: [{ Name: 'Apply', OnStart: tasks }] },
      statusesByModifier: new Map(statuses)
    });

  it('keeps the same status on different targets and different named statuses', () => {
    expect(
      parse(
        [
          add('Burn', fixed('0.8')),
          add('Burn', fixed('0.8'), 'AbilityTargetAdjoinEntity'),
          add('Slow', fixed('0.5'))
        ],
        [
          ['Burn', 'burn-id'],
          ['Slow', 'slow-id']
        ]
      )?.applications
    ).toEqual([
      { statusId: 'burn-id', target: 'primary', baseChance: '0.8' },
      { statusId: 'burn-id', target: 'adjacent', baseChance: '0.8' },
      { statusId: 'slow-id', target: 'primary', baseChance: '0.5' }
    ]);
  });

  it('collapses identical anonymous facts and rejects indistinguishable different chances', () => {
    expect(parse([add('One', fixed('1')), add('Two', fixed('1.0'))])?.applications).toEqual([
      { target: 'primary', baseChance: '1' }
    ]);
    expect(
      parse([add('One', fixed('0.5')), add('Two', fixed('0.8'))])?.applications
    ).toBeUndefined();
    expect(
      parse([add('Named', fixed('0.5')), add('Anonymous', fixed('0.8'))], [['Named', 'named-id']])
        ?.applications
    ).toEqual([{ statusId: 'named-id', target: 'primary', baseChance: '0.5' }]);
    expect(
      parse([add('One', fixed('0.5')), add('Two', fixed('0.8'), 'AbilityTargetAdjoinEntity')])
        ?.applications
    ).toEqual([
      { target: 'primary', baseChance: '0.5' },
      { target: 'adjacent', baseChance: '0.8' }
    ]);
  });

  it('omits unsupported chance expressions while preserving an independent action shift', () => {
    const unsupported = { IsDynamic: true, PostfixExpr: { OpCodes: 'AQAAAAQR' } };
    expect(parse([add('One', unsupported)])).toBeUndefined();
    expect(parse([add('One', fixed('0.8')), add('One', unsupported)])).toBeUndefined();
    expect(parse([add('One', fixed('0.8'), 'AllLightTeam')])).toBeUndefined();
    expect(
      parse([
        add('One', fixed('1.2')),
        { $type: 'RPG.GameCore.ModifyActionDelay', AddNormalizedValue: fixed('-1') }
      ])
    ).toEqual({
      applications: [{ target: 'primary', baseChance: '1.2' }],
      actionShifts: [{ kind: 'advance', ratio: '1' }]
    });
  });
});

describe('static damage multiplier candidates', () => {
  it('deduplicates equivalent decimals and orders multiplier candidates numerically', () => {
    expect(
      normalizeEnemySkillMultipliers(['10', '1.0', '2', '1'].map((value) => parseDecimal(value)))
    ).toEqual(['1.0', '2', '10']);
  });
  const hit = (ratio: string, target = 'AbilityTargetEntity') => ({
    $type: 'RPG.GameCore.DamageByAttackProperty',
    TargetType: { Alias: target },
    AttackProperty: { DamagePercentage: { IsDynamic: false, FixedValue: { Value: ratio } } }
  });
  const source = (onStart: unknown[], otherAbilities: unknown[] = []) => ({
    skillId: 'synthetic',
    triggerKey: 'Skill01',
    params: new Map(),
    character: {
      SkillAbilityList: [
        {
          Skill: 'Skill01',
          AbilityList: ['Execute', ...otherAbilities.map((_, index) => `Other${index}`)]
        }
      ],
      DynamicValues: { Floats: {} }
    },
    ability: {
      AbilityList: [
        { Name: 'Execute', OnStart: onStart },
        ...otherAbilities.map((row, index) => ({ Name: `Other${index}`, OnStart: row }))
      ]
    },
    statusesByModifier: new Map<string, string>()
  });

  it('sums same-path hits exactly and keeps other target roles separate', () => {
    expect(
      parseEnemySkillDetail(source([hit('0.1'), hit('0.2'), hit('2', 'AbilityTargetAdjoinEntity')]))
        ?.damage
    ).toEqual([
      { target: 'primary', multipliers: ['0.3'], scaling: 'attack' },
      { target: 'adjacent', multipliers: ['2'], scaling: 'attack' }
    ]);
  });

  const branch = (success: unknown[], failed: unknown[] = []) => ({
    $type: 'RPG.GameCore.PredicateTaskList',
    SuccessTaskList: success,
    FailedTaskList: failed
  });

  it('counts called resource tasks once per call and preserves sequential equal tasks', () => {
    const point = {
      $type: 'RPG.GameCore.ModifyTeamBoostPoint',
      ModifyFunction: 'Add',
      ModifyValue: { IsDynamic: false, FixedValue: { Value: '1' } }
    };
    const call = {
      $type: 'RPG.GameCore.TriggerAbility',
      TargetType: { Alias: 'Caster' },
      AbilityName: { Value: 'Other0' }
    };
    const fixture = source([call, call], [[point]]);
    const called = fixture.ability.AbilityList[1];
    expect(
      parseEnemySkillDetail({
        ...fixture,
        mountedAbilities: new Map([[called.Name, called]])
      })?.resources
    ).toMatchObject([
      { kind: 'skill-points', value: '1' },
      { kind: 'skill-points', value: '1' }
    ]);
    expect(
      parseEnemySkillDetail(source([branch([point, { ...point }], [{ ...point }, { ...point }])]))
        ?.resources
    ).toMatchObject([
      { kind: 'skill-points', value: '1', condition: { kind: 'conditional' } },
      { kind: 'skill-points', value: '1', condition: { kind: 'conditional' } }
    ]);
  });
  const unknownHit = {
    ...hit('2'),
    AttackProperty: { DamagePercentage: { IsDynamic: true, PostfixExpr: { OpCodes: 'AQABAQQR' } } }
  };

  it('unions branch and ability candidates without prefix/branch or cross-ability sums', () => {
    expect(
      parseEnemySkillDetail(
        source([hit('3'), branch([hit('2')], [hit('4')])], [[hit('6'), hit('6')]])
      )?.damage
    ).toEqual([{ target: 'primary', multipliers: ['2', '3', '4', '12'], scaling: 'attack' }]);
  });

  it('aggregates within branches and callbacks but never across callbacks', () => {
    expect(
      parseEnemySkillDetail(
        source([
          branch([hit('0.1'), hit('0.2')], [hit('0.3')]),
          { $type: 'RPG.GameCore.FireProjectile', OnProjectileHit: [hit('1'), hit('1'), hit('1')] },
          { $type: 'RPG.GameCore.FireProjectile', OnProjectileHit: [hit('2')] }
        ])
      )?.damage
    ).toEqual([{ target: 'primary', multipliers: ['0.3', '2', '3'], scaling: 'attack' }]);
  });

  it('keeps known siblings without publishing a partial local sum', () => {
    const diagnostics: string[] = [];
    expect(
      parseEnemySkillDetail({
        ...source([hit('3'), unknownHit, hit('4')]),
        onDamageDiagnostic: (reason) => diagnostics.push(reason)
      })?.damage
    ).toEqual([
      { target: 'primary', multipliers: ['3', '4'], scaling: 'attack', granularity: 'per-hit' }
    ]);
    expect(diagnostics).toEqual(['damage-unsupported-expression']);
    expect(
      parseEnemySkillDetail(source([branch([hit('2.2')], [unknownHit])]))?.damage?.[0].multipliers
    ).toEqual(['2.2']);
  });

  it('keeps loop values without multiplying by count or summing outer hits', () => {
    expect(
      parseEnemySkillDetail(
        source([
          hit('2'),
          {
            $type: 'RPG.GameCore.LoopExecuteTaskList',
            Count: 5,
            TaskList: [hit('0.9')]
          },
          hit('3')
        ])
      )?.damage?.[0].multipliers
    ).toEqual(['0.9', '2', '3']);
  });

  it('separates unmapped target candidates and does not aggregate their different entities', () => {
    expect(
      parseEnemySkillDetail(
        source([hit('3'), hit('2', 'ParamEntity'), hit('4', 'ProjectileHitEntity')])
      )?.damage
    ).toEqual([
      { target: 'primary', multipliers: ['3'], scaling: 'attack' },
      { multipliers: ['2', '4'], scaling: 'attack' }
    ]);
  });

  it('degrades retargeted entity roles without discarding numbers or summing roles', () => {
    expect(
      parseEnemySkillDetail(
        source([
          { $type: 'RPG.GameCore.Retarget' },
          branch(
            [hit('1.1'), hit('0.9', 'AbilityTargetAdjoinEntity')],
            [hit('2.2'), hit('1.8', 'AbilityTargetAdjoinEntity')]
          )
        ])
      )?.damage
    ).toEqual([{ multipliers: ['0.9', '1.1', '1.8', '2.2'], scaling: 'attack' }]);
  });

  it('preserves local aggregation before a later retarget', () => {
    expect(
      parseEnemySkillDetail(
        source([hit('3'), hit('3'), hit('3'), { $type: 'RPG.GameCore.Retarget' }])
      )?.damage
    ).toEqual([{ target: 'primary', multipliers: ['9'], scaling: 'attack' }]);
  });

  it('does not suppress static values because an unrelated dynamic key is written', () => {
    expect(
      parseEnemySkillDetail(
        source([
          { $type: 'RPG.GameCore.SetDynamicValue', DynamicKey: 'Unrelated' },
          hit('0.1'),
          hit('0.2')
        ])
      )?.damage?.[0].multipliers
    ).toEqual(['0.3']);
  });

  it('rejects a runtime numeric dependency but retains an independent parameter value', () => {
    const dynamicHit = {
      ...hit('2'),
      AttackProperty: {
        DamagePercentage: {
          IsDynamic: true,
          PostfixExpr: { OpCodes: 'AQAR', FixedValues: [], DynamicHashes: [7] }
        }
      }
    };
    const fixture = source([
      { $type: 'RPG.GameCore.SetDynamicValue', DynamicKey: 'RuntimeDamage' },
      dynamicHit,
      hit('2.2')
    ]);
    fixture.character.DynamicValues.Floats = {
      '7': { ReadInfo: { Type: 'DynamicValue', Key: 'RuntimeDamage' } }
    };
    expect(parseEnemySkillDetail(fixture)?.damage?.[0].multipliers).toEqual(['2.2']);
  });

  it('rejects malformed, negative, unresolved and non-attack-scaling values individually', () => {
    expect(
      parseEnemySkillDetail(
        source([
          hit('-1'),
          hit('bad'),
          unknownHit,
          { ...hit('6'), $type: 'RPG.GameCore.DamageByHPProperty' },
          hit('2')
        ])
      )?.damage
    ).toEqual([
      { target: 'primary', multipliers: ['2'], scaling: 'attack', granularity: 'per-hit' }
    ]);
  });

  it('isolates scaling and applies exact per-target weights, including zero and non-unit totals', () => {
    const fixed = (value: string) => ({ IsDynamic: false, FixedValue: { Value: value } });
    const makeHit = (ratio: string, target: string, attack: Record<string, unknown>) => {
      const task = hit(ratio, target);
      return { ...task, AttackProperty: { ...task.AttackProperty, ...attack } };
    };
    const primary = 'AbilityTargetEntity';
    const adjacent = 'AbilityTargetAdjoinEntity';
    expect(
      parseEnemySkillDetail(
        source([
          makeHit('2', primary, { HitSplitRatio: fixed('0.2') }),
          makeHit('2', primary, { HitSplitRatio: fixed('0.3') }),
          makeHit('2', adjacent, { HitSplitRatio: fixed('0') }),
          makeHit('0.05', primary, { FormulaType: 'ByMaxHP', AttackType: 'TrueDamage' }),
          makeHit('0.12', adjacent, { FormulaType: 'ByDefenderMaxHP' })
        ])
      )?.damage
    ).toEqual([
      { target: 'primary', scaling: 'attack', multipliers: ['1'] },
      { target: 'adjacent', scaling: 'attack', multipliers: ['0'] },
      { target: 'primary', scaling: 'caster-max-hp', multipliers: ['0.05'] },
      { target: 'adjacent', scaling: 'target-max-hp', multipliers: ['0.12'] }
    ]);
    const unknown = makeHit('6', primary, { HitSplitRatio: { IsDynamic: true } });
    const diagnostics: string[] = [];
    expect(
      parseEnemySkillDetail({
        ...source([hit('1'), unknown, hit('3')]),
        onDamageDiagnostic: (value) => diagnostics.push(value)
      })?.damage
    ).toEqual([
      { target: 'primary', scaling: 'attack', granularity: 'per-hit', multipliers: ['1', '3'] }
    ]);
    expect(diagnostics).toEqual(['damage-unresolved-split']);
    expect(
      parseEnemySkillDetail(
        source([
          {
            ...makeHit('0.05', primary, { FormulaType: 'ByMaxHP' }),
            OverrideAttacker: { Alias: 'ModifierOwnerSummoner' }
          },
          makeHit('0.1', primary, { FormulaType: 'ByMaxHP', DamageValue: fixed('10') })
        ])
      )?.damage
    ).toBeUndefined();
  });

  it('preserves action candidates and accepts only complete direct healing inputs', () => {
    const fixed = (value: string) => ({ IsDynamic: false, FixedValue: { Value: value } });
    const shift = (value: string, target: string) => ({
      $type: 'RPG.GameCore.ModifyActionDelay',
      TargetType: { Alias: target },
      AddNormalizedValue: fixed(value)
    });
    const heal = {
      $type: 'RPG.GameCore.HealHP',
      TargetType: { Alias: 'CasterSummonedMinions' },
      FormulaType: 'HealByHealerMaxHP',
      HealPercentage: fixed('0.015')
    };
    expect(
      parseEnemySkillDetail(
        source([
          branch([shift('0.2', 'AllLightTeam')], [shift('0.4', 'AllLightTeam')]),
          shift('0.20', 'AllLightTeam'),
          shift('0.3', 'AllTeammate'),
          { $type: 'RPG.GameCore.InsertAction', TargetType: { Alias: 'Caster' } },
          heal,
          { ...heal, HealPercentage: fixed('1'), AliveOnly: false },
          { ...heal, HealPercentage: fixed('0.5'), ModifyValue: fixed('5') },
          { ...heal, HealPercentage: fixed('0.9'), ModifyValue: { IsDynamic: true } },
          { ...heal, $type: 'RPG.GameCore.SetHP' }
        ])
      )
    ).toEqual({
      actionShifts: [
        { kind: 'delay', ratio: '0.2', target: 'player-team' },
        { kind: 'delay', ratio: '0.4', target: 'player-team' },
        { kind: 'delay', ratio: '0.3', target: 'other-enemies' }
      ],
      healing: [
        { ratio: '0.015', scaling: 'caster-max-hp', target: 'summons' },
        { ratio: '0.5', scaling: 'caster-max-hp', target: 'summons', fixed: '5' }
      ]
    });
  });
});

// Representative raw shapes documented in the V4 reports at TurnBasedGameData 957e082a2612.
// A new pin may change numbers. A missing binding or changed task shape needs fixture review.
describe('enemy skill production traces', () => {
  const fixtures = [
    ['1002030', '1002030', '100203001'],
    ['1002030', '100203026', '100203001'],
    ['1002050', '1002050', '100205001'],
    ['1004020', '1004020', '100402003'],
    ['3002022', '3002022', '300202201'],
    ['3003010', '3003010', '300301005'],
    ['3003051', '300305101', '300305101'],
    ['3003051', '300305103', '300305101'],
    ['3003052', '3003052', '300305205'],
    ['3021042', '3021042', '302104201'],
    ['4013010', '4013010', '401301004'],
    ['4013010', '4013010', '401301006'],
    ['4014012', '4014012', '401401207'],
    ['4014012', '4014012', '401401210'],
    ['4014018', '4014018', '401401807'],
    ['4014018', '4014018', '401401808'],
    ['4014030', '401403002', '401403003'],
    ['4064012', '4064012', '406401210'],
    ['5012020', '5012020', '501202002'],
    ['5032010', '5032010', '503201001']
  ] as const;

  let root: string;
  let details: Map<string, Map<string, EnemySkillDetailDomain>>;
  const bindings = new Map<string, { monster: EnemyTaskRaw; skill: EnemyTaskRaw }>();
  beforeAll(async () => {
    root = assertDataRoot();
    const [templates, monsters, skills, statuses] = await Promise.all([
      readTable<EnemyTaskRaw>(root, 'MonsterTemplateConfig'),
      readTable<EnemyTaskRaw>(root, 'MonsterConfig'),
      readTable<EnemyTaskRaw>(root, 'MonsterSkillConfig'),
      readTable<EnemyTaskRaw>(root, 'MonsterStatusConfig')
    ]);
    const monsterById = new Map(monsters.map((row) => [String(row.MonsterID), row]));
    const skillById = new Map(skills.map((row) => [String(row.SkillID), row]));
    const templateIds = new Set<string>(fixtures.map(([templateId]) => templateId));
    const selectedTemplates = templates.filter((row) =>
      templateIds.has(String(row.MonsterTemplateID))
    );
    for (const [templateId, monsterId, skillId] of fixtures) {
      const monster = monsterById.get(monsterId);
      const skill = skillById.get(skillId);
      if (
        !monster ||
        !skill ||
        String(monster.MonsterTemplateID) !== templateId ||
        !monster.SkillList?.some((id: unknown) => String(id) === skillId)
      )
        throw new Error(`Upstream fixture binding changed: ${templateId}:${monsterId}:${skillId}`);
      bindings.set(`${monsterId}:${skillId}`, { monster, skill });
    }
    details = await buildEnemySkillDetails(root, {
      MonsterTemplateConfig: selectedTemplates,
      MonsterConfig: monsters,
      MonsterSkillConfig: skills,
      MonsterStatusConfig: statuses
    });
  }, 120_000);

  function parameter(monsterId: string, skillId: string, index: number) {
    const binding = bindings.get(`${monsterId}:${skillId}`);
    const overrides =
      binding?.monster.OverrideSkillParams?.filter(
        (row: EnemyTaskRaw) => String(row.BOKJJKFCFME) === skillId
      ) ?? [];
    const supplied = overrides[0]?.PBLPLDJKPEI?.[index];
    const value = (supplied ?? binding?.skill.ParamList?.[index])?.Value;
    if (overrides.length > 1 || value === undefined)
      throw new Error(`Upstream SkillParam fixture changed: ${monsterId}:${skillId}[${index}]`);
    return parseDecimal(String(value));
  }

  function numeric(monsterId: string, skillId: string) {
    const detail = details.get(monsterId)?.get(skillId);
    if (!detail) throw new Error(`No numeric output for confirmed fixture ${monsterId}:${skillId}`);
    return detail;
  }

  async function abilityTasks(file: string, name: string): Promise<EnemyTaskRaw[]> {
    const source = await readRaw<{ AbilityList: EnemyTaskRaw[] }>(
      root,
      `Config/ConfigAbility/Monster/${file}.json`
    );
    const ability = source.AbilityList.find(({ Name }) => Name === name);
    if (!Array.isArray(ability?.OnStart))
      throw new Error(`Upstream ability fixture changed: ${file}:${name}`);
    return ability.OnStart;
  }

  it('applies concrete overrides to each damage target under the shared skill', () => {
    const id = '100203001';
    expect(parameter('100203026', id, 0)).not.toBe(parameter('1002030', id, 0));
    for (const monster of ['1002030', '100203026']) {
      expect(numeric(monster, id).damage).toEqual(
        expect.arrayContaining([
          { target: 'primary', multipliers: [parameter(monster, id, 0)], scaling: 'attack' },
          { target: 'adjacent', multipliers: [parameter(monster, id, 1)], scaling: 'attack' }
        ])
      );
    }
  });

  it('uses the original caster and selected target as distinct max-HP scaling owners', async () => {
    const cook = '300301005';
    expect(numeric('3003010', cook).damage).toEqual(
      expect.arrayContaining([
        {
          target: 'enemy-side',
          scaling: 'caster-max-hp',
          multipliers: [parameter('3003010', cook, 2)]
        },
        { target: 'self', scaling: 'caster-max-hp', multipliers: [parameter('3003010', cook, 1)] }
      ])
    );
    const ratio = parameter('401403002', '401403003', 0);
    const tasks = await abilityTasks(
      'Monster_W4_Pollux_00_Ability',
      'Monster_W4_Pollux_00_Skill03_Phase02'
    );
    const weights = new Set<string>();
    for (const selection of tasks.filter(({ $type }) => $type === 'RPG.GameCore.Retarget')) {
      for (const task of (selection.TaskList ?? []) as EnemyTaskRaw[]) {
        const expression = task.AttackProperty?.DamageValue?.PostfixExpr;
        if (expression?.FixedValues?.length === 1 && expression.DynamicHashes?.length === 2)
          weights.add(String(expression.FixedValues[0].Value));
      }
    }
    expect(weights.size, 'Upstream Pollux fixture must have two distinct damage weights').toBe(2);
    expect(numeric('401403002', '401403003').damage).toEqual([
      {
        target: 'selected',
        scaling: 'target-max-hp',
        granularity: 'per-hit',
        multipliers: expect.arrayContaining(
          [...weights].map((weight) =>
            canonicalDecimal(multiplyDecimals([ratio, parseDecimal(weight)]))
          )
        )
      }
    ]);
  });

  it('binds branch-dependent shield amounts through the application and OnCreate callback', async () => {
    const tasks = await abilityTasks(
      'Monster_W2_ArgentiTotem_00_Ability_IF',
      'Monster_W2_ArgentiTotem_02_Skill01_IF_Phase02'
    );
    expect(
      tasks,
      'Upstream fixture must read caster MaxHP before binding the shield'
    ).toContainEqual(
      expect.objectContaining({
        $type: 'RPG.GameCore.SetDynamicValueByProperty',
        Value: 'MaxHP',
        ReadTargetType: expect.objectContaining({ Alias: 'Caster' })
      })
    );
    const id = '302104201';
    const shields = numeric('3021042', id).statusEffects?.flatMap((status) =>
      (status.resources ?? []).map((resource) => ({ condition: status.condition, resource }))
    );
    expect(shields).toEqual(
      expect.arrayContaining(
        (
          [
            [false, 1],
            [true, 0]
          ] as const
        ).map(([negated, index]) => ({
          condition: { kind: 'has-status', statusId: '230240131', target: 'self', negated },
          resource: expect.objectContaining({
            kind: 'shield',
            target: 'self',
            amount: { scaling: 'caster-max-hp', ratio: parameter('3021042', id, index) }
          })
        }))
      )
    );
  });

  it('keeps the checked status separate from the applied status', () => {
    expect(numeric('5032010', '503201001').statusEffects).toContainEqual(
      expect.objectContaining({
        statusId: '250320102',
        condition: { kind: 'has-status', statusId: '250320104', target: 'self', negated: false }
      })
    );
  });

  it('preserves alternate periodic statuses and their concrete override without inventing a layer cap', () => {
    for (const monster of ['300305101', '300305103']) {
      const id = '300305101';
      const effects = numeric(monster, id).statusEffects ?? [];
      const statuses = ['230030501', '230030502'].map((statusId) =>
        effects.find((effect) => effect.statusId === statusId)
      );
      expect(statuses.map((effect) => effect?.target)).toEqual(['primary', 'primary']);
      expect(statuses[0]?.alternative).toBeDefined();
      expect(statuses[0]?.alternative).toBe(statuses[1]?.alternative);
      for (const effect of statuses) {
        expect(effect?.periodicDamage).toContainEqual(
          expect.objectContaining({
            scaling: 'applier-attack',
            ratio: parameter(monster, id, 2),
            granularity: 'per-layer'
          })
        );
        expect(effect?.layers?.max).toBeUndefined();
      }
      const duration = Number(parameter(monster, id, 1));
      expect(statuses.map((effect) => effect?.duration?.turns)).toEqual(
        Array(2).fill(duration > 0 ? duration : undefined)
      );
    }
  });

  it('keeps capped bleed and immediate DoT settlement distinct', async () => {
    const bleedTasks = await abilityTasks(
      'Monster_W1_Soldier02_00_Ability',
      'Monster_W1_CWSoldier_02_Skill02_Phase02'
    );
    const tear = bleedTasks.find((task) => task.ModifierName?.Value === 'MCommon_DOT_Tear');
    const cap = tear?.DynamicValues?.Modifier_Tear_MaxPercentage?.FixedValue?.Value;
    if (cap === undefined)
      throw new Error('Upstream capped bleed fixture no longer includes a fixed cap');
    const bleed = numeric('1002050', '100205001').statusEffects?.flatMap(
      (effect) => effect.periodicDamage ?? []
    );
    expect(bleed).toContainEqual({
      element: 'Physical',
      scaling: 'target-max-hp',
      ratio: parameter('1002050', '100205001', 2),
      granularity: 'per-tick',
      cap: { scaling: 'applier-attack', ratio: String(cap), granularity: 'per-tick' }
    });

    const triggerTasks = await abilityTasks(
      'Monster_W3_Figure_01_Ability',
      'Monster_W3_Figure_01_Skill05_Phase02'
    );
    const selection = triggerTasks.find((task) => task.Predicate?.Flag === 'STAT_DOT');
    expect(selection?.TaskList, 'Upstream DoT dispatch fixture').toContainEqual(
      expect.objectContaining({
        $type: 'RPG.GameCore.TriggerModifierCustomEvent',
        DynamicKey: 'DOT_TriggerRatio',
        EventType: { EnumIndex: 4, Value: '1' }
      })
    );
    const detonated = numeric('3003052', '300305205');
    expect(detonated.resources).toEqual([
      {
        kind: 'dot-trigger',
        target: 'selected-players',
        count: 1,
        ratio: parameter('3003052', '300305205', 0)
      }
    ]);
    expect(detonated.damage).toBeUndefined();
    expect(detonated.statusEffects?.flatMap((effect) => effect.periodicDamage ?? []) ?? []).toEqual(
      []
    );
  });

  it('preserves separate execution paths and the scope of mounted listeners', async () => {
    const id = '406401210';
    const tasks = await abilityTasks(
      'Monster_W4_Serpent_01_Ability_IF',
      'Monster_W4_Serpent_01_IF_SkillP01'
    );
    expect(tasks, 'Upstream fixture must mount the listener controller').toContainEqual(
      expect.objectContaining({
        $type: 'RPG.GameCore.AddModifier',
        ModifierName: { Value: 'MMonster_W4_Serpent_01_IF_DebuffListenerController' }
      })
    );
    const scoped = numeric('4064012', id).statusEffects?.flatMap(
      (status) => status.resources ?? []
    );
    for (const target of ['self', 'summons']) {
      expect(scoped).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: 'toughness',
            target,
            value: String(Number(parameter('4064012', id, 0)) / 3),
            unit: 'points',
            trigger: 'when-hit'
          }),
          expect.objectContaining({
            kind: 'triggered-damage',
            target,
            ratio: parameter('4064012', id, 1),
            scaling: 'caster-max-hp'
          })
        ])
      );
    }
    const skillPoints = numeric('3002022', '300202201').resources ?? [];
    expect(skillPoints.filter(({ kind }) => kind === 'skill-points')).toMatchObject(
      Array.from({ length: 2 }, () => ({
        kind: 'skill-points',
        operation: 'recovery',
        target: 'player-team',
        value: parameter('3002022', '300202201', 0)
      }))
    );
  });

  it('distinguishes protection, distributed damage and damage transfer', () => {
    const resources = (monster: string, skill: string) =>
      numeric(monster, skill).statusEffects?.flatMap((status) => status.resources ?? []);
    expect(resources('1004020', '100402003')).toContainEqual({
      kind: 'protection',
      operation: 'blocks',
      target: 'other-enemies',
      count: 1
    });
    expect(resources('4013010', '401301006')).toContainEqual({
      kind: 'protection',
      operation: 'consumption',
      target: 'self',
      count: 1,
      trigger: 'when-hit'
    });
    expect(numeric('4014012', '401401210').resources).toContainEqual({
      kind: 'shared-damage',
      target: 'all',
      totalRatio: parameter('4014012', '401401210', 0),
      condition: { kind: 'conditional' }
    });
    expect(details.get('4013010')?.get('401301004')?.resources ?? []).not.toContainEqual(
      expect.objectContaining({ kind: 'shared-damage' })
    );
    expect(resources('5012020', '501202002')).toContainEqual({
      kind: 'damage-transfer',
      target: 'primary',
      recipient: 'self',
      ratio: '1',
      trigger: 'when-hit',
      condition: { kind: 'conditional' }
    });
  });

  it('reads the listed and enhanced bounce counts with scoped FT damage and per-hit energy', () => {
    for (const [monster, skillId, parameterSkillId, countSlot, specialKnown] of [
      ['4014012', '401401207', '401401207', 1, false],
      ['4014018', '401401807', '401401807', 1, true],
      ['4014018', '401401808', '401401807', 2, true]
    ] as const) {
      const detail = numeric(monster, skillId);
      const attackCount = Number(parameter(monster, parameterSkillId, countSlot));
      expect(detail.damage).toBeUndefined();
      expect(detail.hitEnergy).toMatchObject({
        kind: 'per-hit',
        value: expect.stringMatching(/^\d+(?:\.\d+)?$/)
      });
      expect(detail.bounce).toEqual(
        expect.arrayContaining([
          {
            attackCount,
            condition: 'standard',
            damage: {
              initial: { scaling: 'attack', ratio: parameter(monster, parameterSkillId, 0) }
            }
          },
          {
            attackCount,
            condition: 'special-action',
            ...(specialKnown
              ? {
                  damage: {
                    initial: { scaling: 'attack', ratio: parameter(monster, parameterSkillId, 3) }
                  }
                }
              : {})
          }
        ])
      );
    }
  });
});
