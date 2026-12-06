import path from 'node:path';
import { access } from 'node:fs/promises';
import { beforeAll, describe, expect, it } from 'vitest';
import { readTable } from '../../scripts/data/raw';
import { decimalEquals, parseDecimal } from '../../scripts/data/decimal';
import { buildEnemySkillDetails } from '../../scripts/data/enemy-skill-details';
import { parseEnemySkillDetail } from '../../scripts/data/enemy-skill-semantics';
import { normalizeEnemySkillMultipliers } from '../../scripts/data/enemy-skill-damage';
import {
  effectiveSkillParams,
  normalizedActionShift,
  resolveSkillValue
} from '../../scripts/data/enemy-skill-params';
import type { EnemySkillDetailDomain } from '../../src/lib/domain/neutral';

const root = process.env.HSR_DATA_ROOT ?? path.resolve(process.cwd(), '../TurnBasedGameData');
const sourceAvailable = await access(
  path.join(root, 'ExcelOutput', 'MonsterStatusConfig.json')
).then(
  () => true,
  () => false
);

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

describe.skipIf(!sourceAvailable)('enemy skill production traces', () => {
  let details: Map<string, Map<string, EnemySkillDetailDomain>>;
  const get = (monsterId: string, skillId: string) => details.get(monsterId)?.get(skillId);
  beforeAll(async () => {
    const [templates, monsters, skills, statuses] = await Promise.all([
      readTable<Record<string, any>>(root, 'MonsterTemplateConfig'),
      readTable<Record<string, any>>(root, 'MonsterConfig'),
      readTable<Record<string, any>>(root, 'MonsterSkillConfig'),
      readTable<Record<string, any>>(root, 'MonsterStatusConfig')
    ]);
    const ids = new Set([
      '4014010',
      '4053010',
      '2002010',
      '1004032',
      '1002011',
      '1002020',
      '1002041',
      '1002050',
      '1003010',
      '1004010',
      '1012010',
      '1013010',
      '1023011',
      '1022010',
      '1002040',
      '1002030',
      '2004010',
      '2023021',
      '2024016',
      '3024010',
      '3024034',
      '3021042',
      '5012020',
      '8015030',
      '3003013',
      '3003010',
      '3003011',
      '3002010',
      '3002011',
      '3002012',
      '3002014',
      '3002015',
      '3002022',
      '3002023',
      '1004020',
      '2012010',
      '3003051',
      '3003052',
      '3003053',
      '4013010',
      '4014012',
      '4014013',
      '4014018',
      '4014021',
      '4014030',
      '4053020',
      '2034010',
      '8003050',
      '8003011',
      '4064012',
      '4064010',
      '4035010',
      '5032010',
      '8012010'
    ]);
    details = await buildEnemySkillDetails(root, {
      MonsterTemplateConfig: templates.filter((row) => ids.has(String(row.MonsterTemplateID))),
      MonsterConfig: monsters,
      MonsterSkillConfig: skills,
      MonsterStatusConfig: statuses
    });
  }, 120_000);

  it('publishes only the scoped numeric resource facts from real bindings', () => {
    const statusResources = (monster: string, skill: string) =>
      get(monster, skill)?.statusEffects?.flatMap((status) => status.resources ?? []);
    const stance = statusResources('4064012', '406401210');
    expect(stance?.map(({ sharedOperation }) => sharedOperation)).toEqual([1, 2, 1, 2]);
    expect(stance?.filter(({ kind }) => kind === 'toughness')).toMatchObject([
      { target: 'self', value: '15', unit: 'points', trigger: 'when-hit' },
      { target: 'summons', value: '15', unit: 'points', trigger: 'when-hit' }
    ]);
    expect(stance?.filter(({ kind }) => kind === 'triggered-damage')).toMatchObject([
      { target: 'self', ratio: '0.005', scaling: 'caster-max-hp' },
      { target: 'summons', ratio: '0.005', scaling: 'caster-max-hp' }
    ]);
    expect(get('4064012', '406401211')?.resources).toBeUndefined();
    expect(get('3021042', '302104201')?.statusEffects).toMatchObject([
      {
        target: 'self',
        condition: { kind: 'has-status', statusId: '230240131', negated: false },
        resources: [{ kind: 'shield', amount: { scaling: 'caster-max-hp', ratio: '0.25' } }]
      },
      {
        target: 'self',
        condition: { kind: 'has-status', statusId: '230240131', negated: true },
        resources: [{ kind: 'shield', amount: { scaling: 'caster-max-hp', ratio: '0.15' } }]
      }
    ]);
    expect(get('8015030', '801503010')?.resources).toContainEqual({
      kind: 'hp',
      target: 'all',
      condition: { kind: 'conditional' },
      operation: 'lose',
      amount: { scaling: 'target-max-hp', ratio: '1' }
    });
    expect(statusResources('1004020', '100402003')).toContainEqual({
      kind: 'protection',
      operation: 'blocks',
      target: 'other-enemies',
      count: 1
    });
    expect(statusResources('4013010', '401301006')).toContainEqual({
      kind: 'protection',
      operation: 'consumption',
      target: 'self',
      count: 1,
      trigger: 'when-hit'
    });
    expect(get('4014012', '401401210')?.resources).toContainEqual({
      kind: 'shared-damage',
      target: 'all',
      totalRatio: '14',
      condition: { kind: 'conditional' }
    });
    expect(
      get('4013010', '401301004')?.resources?.some(({ kind }) => kind === 'shared-damage')
    ).toBeFalsy();
    expect(statusResources('5012020', '501202002')).toContainEqual({
      kind: 'damage-transfer',
      target: 'primary',
      recipient: 'self',
      ratio: '1',
      trigger: 'when-hit',
      condition: { kind: 'conditional' }
    });
    expect(get('4035010', '403501001')?.energyChanges).toBeUndefined();
    expect(get('4035010', '403501007')?.resources).toBeUndefined();
  });

  it('retains independent normal, inserted, and state-specific resource paths', () => {
    for (const [monster, skill] of [
      ['3002022', '300202201'],
      ['3002023', '300202301']
    ]) {
      expect(get(monster, skill)?.resources).toMatchObject(
        Array.from({ length: 2 }, () => ({
          kind: 'skill-points',
          operation: 'recovery',
          target: 'player-team',
          value: '2'
        }))
      );
    }
    expect(get('4053020', '405302005')?.resources).toMatchObject(
      Array.from({ length: 2 }, () => ({
        kind: 'hp',
        operation: 'lose',
        target: 'self',
        amount: { scaling: 'target-max-hp', ratio: '0.05' }
      }))
    );
    expect(get('3024034', '302403404')?.healing).toEqual(
      Array.from({ length: 2 }, () => ({
        scaling: 'target-max-hp',
        target: 'summons',
        ratio: '1'
      }))
    );
    for (const [monster, skill, statusCount] of [
      ['4014013', '401401311', 2],
      ['4014021', '401402101', 1]
    ] as const) {
      const effects = get(monster, skill)?.statusEffects ?? [];
      expect(effects).toHaveLength(statusCount);
      for (const effect of effects) {
        expect(effect.resources).toMatchObject(
          Array.from({ length: 3 }, () => ({
            kind: 'skill-points',
            value: '1',
            trigger: 'when-hit',
            condition: { kind: 'conditional' }
          }))
        );
      }
    }
  });

  it('uses the concrete Monster overrides for damage', () => {
    expect(get('1002030', '100203001')?.damage).toEqual([
      { target: 'primary', multipliers: ['1.3'], scaling: 'attack' },
      { target: 'adjacent', multipliers: ['1'], scaling: 'attack' }
    ]);
    expect(get('100203026', '100203001')?.damage?.[0].multipliers).toEqual(['1']);
    expect(get('4064012', '406401201')?.damage?.[0].multipliers).toEqual(['4']);
    expect(get('406401201', '406401201')?.damage?.[0].multipliers).toEqual(['3.6']);
    expect(get('100402017', '100402001')?.damage?.[0].multipliers).toEqual(['2']);
    expect(get('4035010', '403501001')?.damage?.[0].multipliers).toEqual(['4.5']);
    expect(get('403501001', '403501001')?.damage?.[0].multipliers).toEqual(['4']);
  });

  it('extracts direct damage through the shared collector', () => {
    expect(get('1002011', '100201101')?.damage).toEqual([
      { target: 'all', multipliers: ['2'], scaling: 'attack' }
    ]);
    expect(get('1002020', '100202001')?.damage).toEqual([
      { target: 'primary', multipliers: ['2.5'], scaling: 'attack' }
    ]);
    expect(get('1002041', '100204101')?.damage?.[0].multipliers).toEqual(['3']);
    expect(get('1003010', '100301001')?.damage?.[0].multipliers).toEqual(['3']);
  });

  it('keeps bounded expression support while allowing wrapped values', () => {
    expect(get('2004010', '200401001')?.damage).toEqual([
      { target: 'primary', multipliers: ['2.5'], scaling: 'attack' }
    ]);
    expect(get('1013010', '101301004')?.damage?.[0].multipliers).toEqual(['4']);
    expect(get('3024010', '302401005')?.damage?.[0].multipliers).toEqual(['3.6']);
    expect(get('302401013', '302401005')?.damage?.[0].multipliers).toEqual(['1.75']);
    expect(get('8012010', '801201001')?.damage?.[0].multipliers).toEqual(['2.5']);
    expect(get('1004010', '100401003')?.damage?.[0].multipliers).toEqual(['5']);
  });

  it('keeps target roles and local aggregates without exposing toughness', () => {
    expect(get('1022010', '102201001')?.damage?.[0]).toMatchObject({
      target: 'primary',
      multipliers: ['3']
    });
    expect(get('2004010', '200401003')?.damage?.[0]).toMatchObject({
      target: 'all',
      multipliers: ['2.5']
    });
    expect(get('2012010', '201201002')?.damage?.[0]).toMatchObject({
      target: 'enemy-side',
      multipliers: ['0.4']
    });
    expect(get('4013010', '401301001')?.damage?.[0]).toMatchObject({
      target: 'each-swept',
      multipliers: ['2.8']
    });
    expect(get('4064012', '406401207')?.damage).toEqual([
      { target: 'other-marked', multipliers: ['4'], scaling: 'attack' },
      { target: 'marked', multipliers: ['12'], scaling: 'attack' }
    ]);
    expect(get('4064010', '406401007')?.damage).toEqual([
      { target: 'other-marked', multipliers: ['4.5'], scaling: 'attack' },
      { target: 'marked', multipliers: ['14'], scaling: 'attack' }
    ]);
    expect(get('4064012', '406401204')?.damage?.[0].multipliers).toEqual(['6']);
    expect(get('2004010', '200401002')?.damage).toEqual([
      { target: 'primary', multipliers: ['3'], scaling: 'attack' },
      { target: 'adjacent', multipliers: ['2'], scaling: 'attack' }
    ]);
    expect(get('4064012', '406401205')?.damage).toEqual([
      { target: 'all', multipliers: ['3.5'], scaling: 'attack' }
    ]);
    expect(JSON.stringify(get('1022010', '102201001'))).not.toContain('toughness');
  });

  it.each([
    ['4014018', '401401803', ['1.8', '3.6']],
    ['4014018', '401401805', ['1.4', '2.8']],
    ['4014018', '401401809', ['0.4', '0.8']],
    ['4014018', '401401801', ['1.2', '2.4']],
    ['4014018', '401401806', ['1.6', '3.2']],
    ['2034010', '203401001', ['2']],
    ['4014012', '401401201', ['2.2']]
  ])('collects real conditional/callback values for %s/%s', (monsterId, skillId, expected) => {
    expect(get(monsterId, skillId)?.damage?.[0].multipliers).toEqual(expected);
  });

  it('retains the four retargeted values in an unlabelled group', () => {
    expect(get('4014018', '401401802')?.damage).toEqual([
      { multipliers: ['0.9', '1.1', '1.8', '2.2'], scaling: 'attack' }
    ]);
  });

  it('retains the real loop-contained value without inventing repetition', () => {
    expect(get('8003050', '800305004')?.damage).toEqual([
      { target: 'primary', multipliers: ['4.5'], scaling: 'attack' }
    ]);
  });

  it('associates configured probabilities with concrete status targets', () => {
    const figure = get('3003051', '300305101');
    expect(figure?.applications).toBeUndefined();
    expect(figure?.statusEffects).toMatchObject([
      { statusId: '230030501', target: 'primary', baseChance: '1' },
      { statusId: '230030502', target: 'primary', baseChance: '1' }
    ]);
    expect(get('1002040', '100204001')?.statusEffects?.[0]).toMatchObject({
      statusId: '210010101',
      baseChance: '1',
      duration: { turns: 2 },
      properties: [{ property: 'defence', unit: 'ratio', value: '-0.5', granularity: 'status' }]
    });
    expect(get('2004010', '200401004')?.statusEffects?.[0]).toMatchObject({
      kind: 'mind-control',
      target: 'primary',
      baseChance: '1.2',
      duration: { turns: 3 }
    });
    expect(get('300301301', '300301301')?.statusEffects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          target: 'primary',
          baseChance: '0.5',
          properties: [{ property: 'speed', unit: 'ratio', value: '-0.2', granularity: 'status' }]
        })
      ])
    );
    expect(get('201201001', '201201001')?.statusEffects).toMatchObject(
      [2, 1].map((selectionLimit) => ({
        target: 'selected-players',
        selectionLimit,
        condition: { kind: 'conditional' },
        baseChance: '0.8',
        properties: [{ property: 'defence', unit: 'ratio', value: '-0.3', granularity: 'status' }]
      }))
    );
    expect(
      get('401301001', '401301004')?.statusEffects?.flatMap(({ properties }) => properties ?? []) ??
        []
    ).not.toContainEqual(expect.objectContaining({ property: 'damage-taken' }));
  });

  it('publishes distinct rate, point and mitigation channels from locked status writes', () => {
    for (const [monster, skill, property, unit, value] of [
      ['1002020', '100202002', 'attack', 'ratio', '0.3'],
      ['1004032', '100403205', 'speed', 'points', '50'],
      ['1004010', '100401005', 'damage-dealt', 'ratio', '0.25'],
      ['2002010', '200201001', 'damage-taken', 'ratio', '0.25'],
      ['4014010', '401401009', 'damage-reduction', 'ratio', '0.3'],
      ['4053010', '405301002', 'resistance', 'ratio', '-0.15']
    ]) {
      const properties = get(monster, skill)?.statusEffects?.flatMap(
        (status) => status.properties ?? []
      );
      expect(properties).toContainEqual({ property, unit, value, granularity: 'status' });
    }
  });

  it('publishes the checked status identity independently of the applied status', () => {
    expect(get('5032010', '503201001')?.statusEffects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          statusId: '250320102',
          condition: {
            kind: 'has-status',
            statusId: '250320104',
            target: 'self',
            negated: false
          }
        })
      ])
    );
  });

  it('keeps complete periodic formulas, targets, alternatives and overrides associated', () => {
    const shockComponent = {
      element: 'Lightning',
      ratio: '0.75',
      scaling: 'applier-attack',
      granularity: 'per-tick'
    };
    expect(get('200401001', '200401001')?.statusEffects).toMatchObject([
      {
        target: 'primary',
        baseChance: '1',
        duration: { turns: 3 },
        layers: { max: 1 },
        periodicDamage: [shockComponent]
      }
    ]);
    expect(get('200401001', '200401002')?.statusEffects).toMatchObject([
      {
        target: 'adjacent',
        condition: { kind: 'conditional' },
        periodicDamage: [shockComponent]
      }
    ]);
    const effects = get('300305101', '300305101')?.statusEffects;
    expect(effects).toMatchObject([
      {
        alternative: 'r1',
        duration: { turns: 2 },
        layers: { perStack: 1 },
        periodicDamage: [{ element: 'Wind', ratio: '0.9', granularity: 'per-layer' }]
      },
      {
        alternative: 'r1',
        duration: { turns: 2 },
        layers: { perStack: 1 },
        periodicDamage: [
          {
            element: 'Lightning',
            ratio: '0.9',
            granularity: 'per-layer'
          }
        ]
      }
    ]);
    expect(effects?.map(({ layers }) => layers?.max)).toEqual([undefined, undefined]);
    expect(
      get('300305103', '300305101')?.statusEffects?.map(({ duration, periodicDamage }) => [
        duration,
        periodicDamage?.[0].ratio
      ])
    ).toEqual([
      [undefined, '1.2'],
      [undefined, '1.2']
    ]);
  });

  it('reads both branches of the HP-scaled bleed cap from pinned parameters', () => {
    expect(get('1002050', '100205001')?.statusEffects?.[0]?.periodicDamage).toEqual([
      {
        element: 'Physical',
        scaling: 'target-max-hp',
        ratio: '0.15',
        granularity: 'per-tick',
        cap: { scaling: 'applier-attack', ratio: '5', granularity: 'per-tick' }
      }
    ]);
  });

  it('keeps action shifts and omits skills without supported numeric facts', () => {
    expect(get('1022010', '102201001')?.actionShifts).toEqual([
      { kind: 'delay', ratio: '0.5', target: 'primary' }
    ]);
    expect(get('2004010', '200401004')?.actionShifts).toEqual([
      { kind: 'advance', ratio: '1', target: 'primary' }
    ]);
    for (const [monster, id, ratio] of [
      ['3003051', '300305105', '1'],
      ['300305103', '300305105', '1'],
      ['3003052', '300305205', '1.25'],
      ['3003053', '300305305', '1']
    ]) {
      const detail = get(monster, id);
      expect(detail?.resources).toEqual([
        { kind: 'dot-trigger', target: 'selected-players', count: 1, ratio }
      ]);
      expect(detail?.damage).toBeUndefined();
      expect(detail?.statusEffects?.flatMap((effect) => effect.periodicDamage ?? []) ?? []).toEqual(
        []
      );
    }
    expect(get('4013010', '401301005')).toBeUndefined();
    expect(get('4064012', '406401202')).toBeUndefined();
    expect(get('4064012', '406401201')?.applications).toBeUndefined();
  });

  it('assigns Kitchen Accident and Pollux scaling from the bound config', () => {
    for (const [monster, skill, ratio] of [
      ['3003010', '300301005', '0.05'],
      ['3003011', '300301105', '0.0025000002']
    ]) {
      expect(get(monster, skill)?.damage).toEqual([
        { target: 'enemy-side', scaling: 'caster-max-hp', multipliers: [ratio] },
        { target: 'self', scaling: 'caster-max-hp', multipliers: ['0.3'] }
      ]);
    }
    for (const [monster, multipliers] of [
      ['4014030', ['0.045', '0.12']],
      ['401403002', ['0.015', '0.04']]
    ] as const) {
      expect(get(monster, '401403003')?.damage).toEqual([
        { target: 'selected', scaling: 'target-max-hp', granularity: 'per-hit', multipliers }
      ]);
    }
  });

  it('publishes distinct Hoolay targets and verified direct healing operations', () => {
    expect(get('2034010', '203401003')?.actionShifts).toEqual([
      { kind: 'delay', ratio: '0.2', target: 'player-team' },
      { kind: 'delay', ratio: '0.3', target: 'other-enemies' }
    ]);
    expect(get('1012010', '101201002')?.healing).toEqual([
      { target: 'enemy-team', ratio: '0.25', scaling: 'caster-max-hp' }
    ]);
    expect(get('2024016', '202401609')?.healing).toEqual([
      { target: 'summons', ratio: '0.015', scaling: 'caster-max-hp' }
    ]);
    expect(get('4035010', '403501007')?.healing).toEqual([
      { target: 'selected-enemies', scaling: 'target-max-hp', ratio: '1', conditional: true }
    ]);
    expect(get('5032010', '503201002')?.healing).toEqual([
      { target: 'primary', scaling: 'target-max-hp', ratio: '0.02' }
    ]);
  });

  it('publishes WithHearse counts with an unresolved special-action multiplier', () => {
    for (const monster of ['4014012', '401401201', '401401202']) {
      for (const [skill, attackCount] of [
        ['401401207', 5],
        ['401401208', 10]
      ] as const) {
        const detail = get(monster, skill);
        expect(detail?.damage).toBeUndefined();
        expect(detail?.hitEnergy).toEqual({ kind: 'per-hit', value: '5' });
        expect(detail?.bounce).toEqual([
          {
            attackCount,
            condition: 'standard',
            damage: { initial: { scaling: 'attack', ratio: '0.9' } }
          },
          { attackCount, condition: 'special-action' }
        ]);
      }
    }
  });

  it('keeps both FT multipliers paired with their configured counts', () => {
    for (const [skill, attackCount] of [
      ['401401807', 5],
      ['401401808', 10]
    ] as const) {
      const detail = get('4014018', skill);
      expect(detail?.damage).toBeUndefined();
      expect(detail?.hitEnergy).toEqual({ kind: 'per-hit', value: '5' });
      expect(detail?.bounce).toEqual([
        {
          attackCount,
          condition: 'standard',
          damage: { initial: { scaling: 'attack', ratio: '1.2' } }
        },
        {
          attackCount,
          condition: 'special-action',
          damage: { initial: { scaling: 'attack', ratio: '0.6' } }
        }
      ]);
    }
  });

  it.each([
    ['1013010', '101301009', [{ target: 'primary', value: '10' }]],
    ['2004010', '200401006', [{ target: 'primary', value: '10' }]],
    ['2023021', '202302104', [{ target: 'all', value: '4.4' }]],
    [
      '8003011',
      '800301106',
      [
        { target: 'primary', value: '15' },
        { target: 'adjacent', value: '7.5' }
      ]
    ]
  ])('resolves complete hit energy from %s/%s', (monsterId, skillId, rows) => {
    expect(get(monsterId, skillId)?.hitEnergy).toEqual({ kind: 'cast', rows });
  });

  it('omits Hoolay’s zero and the incomplete Searing Prowler cast', () => {
    for (const [monsterId, skillId] of [
      ['2034010', '203401003'],
      ['1023011', '102301106']
    ]) {
      expect(get(monsterId, skillId)?.damage?.length).toBeGreaterThan(0);
      expect(get(monsterId, skillId)?.hitEnergy).toBeUndefined();
    }
  });

  it.each([
    ['3002010', '300201001', 'recovery', 'primary', 'max-energy-ratio', '0.5'],
    ['3002010', '300201002', 'reduction', 'all', 'max-energy-ratio', '0.2'],
    ['3002012', '300201201', 'recovery', 'primary', 'max-energy-ratio', '0.2'],
    ['3002012', '300201202', 'reduction', 'all', 'points', '5'],
    ['3002011', '300201102', 'reduction', 'all', 'points', '15'],
    ['3002014', '300201402', 'reduction', 'all', 'max-energy-ratio', '0.2'],
    ['3002015', '300201502', 'reduction', 'all', 'points', '15']
  ])(
    'reads the independent energy effect on %s/%s',
    (monsterId, skillId, kind, target, unit, value) => {
      expect(get(monsterId, skillId)?.energyChanges).toEqual([{ kind, target, unit, value }]);
    }
  );
});
