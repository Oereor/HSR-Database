import { describe, expect, it } from 'vitest';
import { parseDecimal } from '../../scripts/data/decimal';
import {
  buildEnemySkillFacts,
  groupEnemySkillFacts,
  presentEnemySkillResources
} from '../../src/lib/domain/enemy-skill-facts';
import type { EnemySkillDetail } from '../../src/lib/domain/types';

const n = (value: string) => parseDecimal(value);
const groups = (detail?: EnemySkillDetail) => groupEnemySkillFacts(buildEnemySkillFacts(detail));

describe('enemy skill fact presentation', () => {
  it('filters ordinary stack readings without leaving empty status groups or hiding base chance', () => {
    const detail: EnemySkillDetail = {
      statusEffects: [
        { key: 's1', target: 'primary', layers: { initial: 1, max: 1, perStack: 1 } },
        { key: 's2', target: 'primary', alternative: 'r1', baseChance: n('1'), layers: { max: 1 } },
        {
          key: 's3',
          target: 'primary',
          alternative: 'r1',
          layers: { initial: 2, max: 3, perStack: 2 }
        }
      ]
    };
    const status = groups(detail).filter((group) => group.kind === 'status-effect');
    expect(status).toHaveLength(2);
    expect(status[0].effect).toMatchObject({ key: 's2', alternative: 'r1', baseChance: '1' });
    expect(status[0].effect.layers).toBeUndefined();
    expect(status[1].effect.layers).toEqual({ initial: 2, max: 3, perStack: 2 });
    expect(detail.statusEffects?.[1].layers?.max).toBe(1);
  });

  it('shows checked status names when they distinguish numeric candidates', () => {
    const effects: NonNullable<EnemySkillDetail['statusEffects']> = [false, true].map(
      (negated, i) => ({
        key: 's' + (i + 1),
        target: 'primary',
        statusId: '1',
        conditionName: 'Fixture',
        condition: { kind: 'has-status', target: 'self', statusId: '2', negated },
        duration: { turns: i + 2 }
      })
    );
    const status = (list: typeof effects) =>
      groups({ statusEffects: list })
        .filter((group) => group.kind === 'status-effect')
        .map(({ showConditionName }) => showConditionName);
    expect(status(effects)).toEqual([true, true]);
    expect(status(effects.slice(0, 1))).toEqual([false]);
    expect(status(effects.map((effect) => ({ ...effect, duration: { turns: 2 } })))).toEqual([
      false,
      false
    ]);
  });

  it('keeps fact order, targets, and candidate values without joining unknown damage targets', () => {
    const detail: EnemySkillDetail = {
      damage: [
        { target: 'primary', multipliers: [n('1.3'), n('3.123456789')], scaling: 'attack' },
        { target: 'adjacent', multipliers: [n('1')], scaling: 'attack' },
        { multipliers: [n('2'), n('8')], scaling: 'attack' },
        { target: 'all', multipliers: [n('1')], scaling: 'attack' }
      ],
      hitEnergy: { kind: 'cast', rows: [{ target: 'all', value: n('4.4') }] },
      energyChanges: [
        { kind: 'recovery', target: 'primary', unit: 'points', value: n('10') },
        { kind: 'reduction', target: 'all', unit: 'max-energy-ratio', value: n('0.2') },
        { kind: 'reduction', target: 'all', unit: 'points', value: n('15') }
      ],
      applications: [{ baseChance: n('0.8') }],
      actionShifts: [
        { kind: 'delay', ratio: n('0.5') },
        { kind: 'advance', ratio: n('1') },
        { kind: 'delay', ratio: n('0.25') }
      ]
    };
    for (const row of detail.damage!) {
      Object.freeze(row.multipliers);
      Object.freeze(row);
    }
    Object.freeze(detail.damage);
    Object.freeze(detail);
    const before = JSON.stringify(detail);
    const facts = buildEnemySkillFacts(detail);
    const flow = groups(detail);
    expect(flow.map(({ kind }) => kind)).toEqual([
      'damage',
      'damage',
      'damage',
      'hit-energy',
      'energy-change',
      'energy-change',
      'energy-change',
      'base-chance',
      'action-shift',
      'action-shift',
      'action-shift'
    ]);
    expect(
      flow
        .filter((group) => group.kind === 'damage')
        .map(({ facts }) => facts.map(({ target, values }) => [target, values]))
    ).toEqual([
      [
        ['primary', ['1.3', '3.123456789']],
        ['adjacent', ['1']]
      ],
      [[undefined, ['2', '8']]],
      [['all', ['1']]]
    ]);
    expect(facts.filter((fact) => fact.kind === 'energy-change')).toMatchObject([
      { operation: 'recovery', value: '10', unit: 'points', target: 'primary' },
      { operation: 'reduction', value: '0.2', unit: 'max-energy-ratio', target: 'all' },
      { operation: 'reduction', value: '15', unit: 'points', target: 'all' }
    ]);
    expect(
      facts
        .filter((fact) => fact.kind === 'action-shift')
        .map(({ direction, value }) => [direction, value])
    ).toEqual([
      ['delay', '0.5'],
      ['advance', '1'],
      ['delay', '0.25']
    ]);
    expect(JSON.stringify(detail)).toBe(before);
    expect(groups(detail)).toEqual(flow);
  });

  it('compacts hit energy only for known matching roles or matching per-hit phases', () => {
    const blast = (value: string) =>
      groups({
        hitEnergy: {
          kind: 'cast',
          rows: [
            { target: 'primary', value: n('4.40') },
            { target: 'adjacent', value: n(value) }
          ]
        }
      })[0];
    expect(blast('4.4')).toMatchObject({
      compact: true,
      facts: [
        { target: 'primary', value: '4.40' },
        { target: 'adjacent', value: '4.4' }
      ]
    });
    expect(blast('4.40000000000000001')).toMatchObject({ compact: false });
    expect(
      groups({ hitEnergy: { kind: 'cast', rows: [{ target: 'each-swept', value: n('5') }] } })[0]
    ).toMatchObject({ compact: false });
    const bounce = (value: string) =>
      groups({ hitEnergy: { kind: 'per-hit', initial: n('5'), subsequent: n(value) } })[0];
    expect(bounce('5.0')).toMatchObject({ compact: true });
    expect(bounce('10')).toMatchObject({
      compact: false,
      facts: [
        { granularity: 'per-hit', timing: 'initial', value: '5' },
        { granularity: 'per-hit', timing: 'subsequent', value: '10' }
      ]
    });
    expect(groups({ hitEnergy: { kind: 'per-hit', value: n('5') } })[0]).toMatchObject({
      compact: true,
      facts: [{ granularity: 'per-hit', value: '5' }]
    });
  });

  it('keeps state identity and exact chance when shrinking a repeated main and adjacent chance', () => {
    const input: EnemySkillDetail = {
      applications: [
        { statusId: 'a', name: 'Synthetic A', target: 'primary', baseChance: n('1') },
        { statusId: 'a', name: 'Synthetic A', target: 'primary', baseChance: n('1.0') },
        { statusId: 'a', name: 'Synthetic A', target: 'adjacent', baseChance: n('1.0') },
        { statusId: 'b', name: 'Synthetic B', target: 'primary', baseChance: n('1') },
        { statusId: 'c', name: 'Synthetic A', target: 'primary', baseChance: n('0.8') },
        { statusId: 'c', name: 'Synthetic A', target: 'adjacent', baseChance: n('0.9') }
      ]
    };
    expect(
      groups(input).map(
        (group) =>
          group.kind === 'base-chance' &&
          group.facts.map(({ statusId, target, value }) => [statusId, target, value])
      )
    ).toEqual([
      [
        ['a', 'primary', '1'],
        ['a', 'adjacent', '1.0']
      ],
      [['b', 'primary', '1']],
      [['c', 'primary', '0.8']],
      [['c', 'adjacent', '0.9']]
    ]);
  });

  it('keeps associateable anonymous probabilities and omits ambiguous ones', () => {
    const anonymous = (target: 'primary' | 'adjacent' | undefined, value: string) => ({
      target,
      baseChance: n(value)
    });
    expect(
      buildEnemySkillFacts({
        applications: [
          anonymous('primary', '1'),
          anonymous('adjacent', '1.0'),
          anonymous(undefined, '1')
        ]
      })
    ).toMatchObject([{ target: 'primary' }, { target: 'adjacent' }, { target: undefined }]);
    expect(
      buildEnemySkillFacts({
        applications: [
          anonymous(undefined, '0.5'),
          anonymous('primary', '0.6'),
          anonymous('primary', '0.8'),
          { ...anonymous('adjacent', '0.7'), statusId: 'a' }
        ]
      })
    ).toMatchObject([{ statusId: 'a', target: 'adjacent', value: '0.7' }]);
    expect(
      groups({ applications: [anonymous(undefined, '0.2'), anonymous(undefined, '0.3')] })
    ).toEqual([]);
    expect(groups()).toEqual([]);
    expect(groups({ damage: [], applications: [], actionShifts: [], energyChanges: [] })).toEqual(
      []
    );
  });
});

describe('resource display equivalence', () => {
  const value = parseDecimal('15');
  const reduction = {
    kind: 'toughness',
    operation: 'reduce',
    target: 'self',
    value,
    unit: 'points',
    condition: { kind: 'conditional' },
    trigger: 'when-hit',
    sharedOperation: 1
  } as const;
  it('combines a proved per-target operation once without summing or losing sequential reads', () => {
    const summon = { ...reduction, target: 'summons' } as const;
    expect(presentEnemySkillResources([summon, reduction]).map(({ target }) => target)).toEqual([
      'self-and-summons'
    ]);
    const readings = presentEnemySkillResources([
      reduction,
      summon,
      { ...reduction, sharedOperation: undefined }
    ]);
    expect(
      readings.map(({ fact, target }) => [fact.kind, target, 'value' in fact && fact.value])
    ).toEqual([
      ['toughness', 'self-and-summons', '15'],
      ['toughness', 'self', '15']
    ]);
    expect(
      presentEnemySkillResources([reduction, { ...summon, sharedOperation: undefined }])
    ).toHaveLength(2);
    expect(
      presentEnemySkillResources([reduction, { ...summon, trigger: 'on-stack' }])
    ).toHaveLength(2);
    expect(
      presentEnemySkillResources([reduction, { ...summon, operation: 'restore' }])
    ).toHaveLength(2);
  });
});
