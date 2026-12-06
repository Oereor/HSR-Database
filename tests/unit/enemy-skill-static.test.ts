import { describe, expect, it } from 'vitest';
import { parseDecimal } from '../../scripts/data/decimal';
import { parseEnemySkillDetail } from '../../scripts/data/enemy-skill-semantics';
import { analyzeEnemyStaticValues } from '../../scripts/data/enemy-skill-static';
import { dynamicKeyHash, evaluateStaticExpression } from '../../scripts/data/static-postfix';

const fixed = (value: string) => ({ IsDynamic: false, FixedValue: { Value: value } });
const expression = (bytes: number[], constants: string[] = [], hashes: number[] = []) => ({
  IsDynamic: true,
  PostfixExpr: {
    OpCodes: Buffer.from(bytes).toString('base64'),
    FixedValues: constants.map((Value) => ({ Value })),
    DynamicHashes: hashes
  }
});
const direct = (key: string) => expression([1, 0, 17], [], [dynamicKeyHash(key)]);
const set = (key: string, value: unknown, extra = {}) => ({
  $type: 'RPG.GameCore.SetDynamicValue',
  DynamicKey: { Value: key },
  Value: value,
  ...extra
});
const checkpoint = () => ({ $type: 'RPG.GameCore.WaitSecond' });
const branch = (success: unknown[], failure: unknown[]) => ({
  $type: 'RPG.GameCore.PredicateTaskList',
  SuccessTaskList: success,
  FailedTaskList: failure
});
const absent = () => undefined;

describe('bounded static postfix evaluation', () => {
  it('retains exact arithmetic across multiple reads and preserves operand order', () => {
    const { value } = evaluateStaticExpression(
      expression([0, 0, 1, 0, 3, 1, 1, 4, 0, 1, 5, 14, 17], ['0.5', '2'], [17, 22]),
      (hash) => parseDecimal(hash === 17 ? '1.25' : '0.4')
    ) as { value: string };
    expect(value).toBe('0.15');
    expect(
      evaluateStaticExpression(expression([0, 0, 0, 1, 2, 17], ['0.1', '-0.1']), absent)
    ).toMatchObject({ value: '0' });
  });

  it.each([
    [[0, 0, 0, 1, 5, 17], ['1', '6'], [], 'nonterminating-decimal'],
    [[0, 0, 0, 1, 5, 17], ['1', '0'], [], 'zero-divisor'],
    [[0, 1, 17], ['0'], [], 'operand-index'],
    [[4, 17], [], [], 'stack-underflow'],
    [[0, 0, 0, 0, 17], ['0'], [], 'terminal-stack'],
    [[0, 0], ['0'], [], 'missing-terminator'],
    [[0, 0, 17, 4], ['0'], [], 'trailing-instructions'],
    [[6, 17], [], [], 'unknown-opcode'],
    [[1, 0, 17], [], [1], 'unbound-hash'],
    [[0, 0, 17], ['9'.repeat(129)], [], 'invalid-constant'],
    [[...Array<number>(769).fill(0), 17], [], [], 'base64']
  ] as [number[], string[], number[], string][])(
    'rejects invalid static operands %s (%s)',
    (bytes, constants, hashes, reason) => {
      expect(evaluateStaticExpression(expression(bytes, constants, hashes), absent)).toMatchObject({
        reason
      });
    }
  );

  it('distinguishes malformed encoding, invalid constants, and runtime inputs', () => {
    const malformed = expression([1, 0, 17], [], [1]);
    malformed.PostfixExpr.OpCodes += ' ';
    expect(evaluateStaticExpression(malformed, absent)).toEqual({ reason: 'base64' });
    expect(evaluateStaticExpression(fixed('0'), absent)).toMatchObject({ value: '0' });
    expect(
      evaluateStaticExpression(direct('runtime'), () => ({ reason: 'runtime-read' }))
    ).toMatchObject({ reason: 'runtime-read' });
  });
});

describe('concrete Ability value environments', () => {
  it('tracks consecutive writes and invalidates overwritten slots and other invocation frames', () => {
    const before = checkpoint();
    const after = checkpoint();
    const other = checkpoint();
    const callback = checkpoint();
    const x = direct('x');
    const values = analyzeEnemyStaticValues(
      [
        {
          OnStart: [
            set('x', fixed('2')),
            set('y', expression([1, 0, 0, 0, 4, 17], ['3'], [dynamicKeyHash('x')])),
            set('x', fixed('4'), { ContextScope: 'ContextAbility' }),
            before,
            { $type: 'RPG.GameCore.SetDynamicValueByRandom', DynamicKey: 'x' },
            after
          ],
          OnHit: [callback]
        },
        { OnStart: [other] }
      ],
      absent
    );
    expect(values.resolve(x, before)).toBe('4');
    expect(values.resolve(direct('y'), before)).toBe('6');
    expect(values.resolve(x, after)).toBeUndefined();
    expect(values.resolve(direct('y'), after)).toBe('6');
    expect(values.resolve(x, other)).toBeUndefined();
    expect(values.resolve(x, callback)).toBeUndefined();
  });

  it('joins equal values, preserves correlated alternatives, and retains unknown operands', () => {
    const equal = checkpoint();
    const different = checkpoint();
    const unknown = checkpoint();
    const product = expression([1, 0, 1, 1, 4, 17], [], [dynamicKeyHash('x'), dynamicKeyHash('y')]);
    const values = analyzeEnemyStaticValues(
      [
        {
          OnStart: [
            branch([set('x', fixed('2'))], [set('x', fixed('2.00'))]),
            equal,
            branch(
              [set('x', fixed('2')), set('y', fixed('5'))],
              [set('x', fixed('3')), set('y', fixed('7'))]
            ),
            different,
            branch([set('z', fixed('0'))], [set('z', direct('runtime'))]),
            unknown
          ]
        }
      ],
      absent
    );
    expect(values.resolve(direct('x'), equal)).toBe('2');
    expect(values.statesAt(equal)).toHaveLength(1);
    expect(values.statesAt(different).map((state) => values.inState(state, product))).toEqual([
      '10',
      '21'
    ]);
    expect(values.resolve(product, different)).toBeUndefined();
    expect(values.resolve(direct('z'), unknown)).toBeUndefined();
    expect(
      new Set(values.statesAt(unknown).map((state) => values.inState(state, direct('z'))))
    ).toEqual(new Set(['0', undefined]));
  });

  it('selects a scoped equality branch and refuses loop-carried input before the first write', () => {
    const matched = checkpoint();
    const stale = checkpoint();
    const after = checkpoint();
    const values = analyzeEnemyStaticValues(
      [
        {
          OnStart: [
            set('x', fixed('2'), { ContextScope: 'ContextAbility' }),
            {
              ...branch([set('y', fixed('7'))], [set('y', fixed('8'))]),
              Predicate: {
                $type: 'RPG.GameCore.ByCompareDynamicValue',
                CompareType: 'Equal',
                TargetType: 'Caster',
                DynamicKey: 'x',
                ContextScope: 'ContextAbility',
                CompareValue: fixed('2')
              }
            },
            matched,
            {
              $type: 'RPG.GameCore.LoopExecuteTaskList',
              MaxLoopCount: fixed('2'),
              TaskList: [stale, set('x', fixed('9'))]
            },
            after
          ]
        }
      ],
      absent
    );
    expect(values.resolve(direct('y'), matched)).toBe('7');
    expect(values.resolve(direct('x'), stale)).toBeUndefined();
    expect(values.resolve(direct('x'), after)).toBeUndefined();
  });
});

describe('selected hit loops', () => {
  it('keeps the configured count and damage when a selected hit lacks a recoverable SP ratio', () => {
    const attack = (ratio: string) => ({
      $type: 'RPG.GameCore.DamageByAttackProperty',
      TargetType: 'ParamEntity',
      AttackProperty: { DamagePercentage: fixed(ratio) }
    });
    const loop = (count: string, tasks: unknown[]) => ({
      $type: 'RPG.GameCore.LoopExecuteTaskList',
      MaxLoopCount: fixed(count),
      TaskList: [
        {
          $type: 'RPG.GameCore.Retarget',
          TargetType: 'AllEnemy',
          MaxNumber: fixed('1'),
          ByRandom: true,
          TaskList: tasks
        }
      ]
    });
    const source = {
      skillId: 'synthetic',
      triggerKey: 'Skill01',
      params: new Map(),
      statusesByModifier: new Map(),
      character: { SkillList: [{ Name: 'Skill01', EntryAbility: 'Example' }] },
      ability: {
        AbilityList: [
          { Name: 'Example', OnStart: [loop('1', [attack('2')]), loop('4', [attack('3')])] }
        ]
      }
    };
    expect(parseEnemySkillDetail(source)).toEqual({
      bounce: [
        {
          attackCount: 5,
          damage: {
            initial: { ratio: '2', scaling: 'attack' },
            subsequent: { ratio: '3', scaling: 'attack' }
          }
        }
      ]
    });
    expect(
      parseEnemySkillDetail({
        ...source,
        ability: {
          AbilityList: [
            {
              Name: 'Example',
              OnStart: [loop('1', [attack('2')]), loop('4', [branch([attack('3')], [])])]
            }
          ]
        }
      })?.bounce
    ).toBeUndefined();
  });
});
