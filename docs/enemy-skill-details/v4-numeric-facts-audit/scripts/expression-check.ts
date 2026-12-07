import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDecimal } from '../../../../scripts/data/decimal.js';
import { resolveSkillValue } from '../../../../scripts/data/enemy-skill-params.js';
import { readRaw, readTable } from '../../../../scripts/data/raw.js';
import type { Raw } from '../../hit-energy-investigation/source.js';
import { triggerParams } from '../../hit-energy-investigation/traversal.js';
import {
  candidateDynamicHash,
  evaluateAdjacentWrite,
  evaluateStaticExpression,
  inspectPostfix
} from './expression.js';

const d = parseDecimal;
const record = (code: string, fixed: string[] = [], hashes: number[] = []): Raw => ({
  IsDynamic: true,
  PostfixExpr: {
    OpCodes: code,
    FixedValues: fixed.map((Value) => ({ Value })),
    DynamicHashes: hashes
  }
});
const bytes = (...program: number[]) => Buffer.from(program).toString('base64');
const read = (hash: number) =>
  new Map([
    [1, d('1.2')],
    [2, d('3')],
    [3, d('0')]
  ]).get(hash);

assert.deepEqual(inspectPostfix('AQABAQECBAIBAwUR'), [1, 0, 1, 1, 1, 2, 4, 2, 1, 3, 5, 17]);
assert.equal(inspectPostfix(' AQAR'), undefined);
assert.deepEqual(evaluateStaticExpression({ IsDynamic: false, FixedValue: { Value: '0' } }, read), {
  value: '0',
  dynamicReads: 0
});
assert.deepEqual(evaluateStaticExpression(record('AAAR', ['0.25']), read), {
  value: '0.25',
  dynamicReads: 0
});
assert.deepEqual(evaluateStaticExpression(record('AAABAAQR', ['0.5'], [1]), read), {
  value: '0.6',
  dynamicReads: 1
});
assert.deepEqual(evaluateStaticExpression(record('AQABAQQR', [], [1, 2]), read), {
  value: '3.6',
  dynamicReads: 2
});
assert.equal(
  (evaluateStaticExpression(record('AQABAQQR', [], [1, 2]), read, 'single-hash') as Raw).reason,
  'multi-hash-tier'
);
assert.deepEqual(evaluateStaticExpression(record('AAABAAMR', ['0'], [1]), read), {
  value: '-1.2',
  dynamicReads: 1
});
assert.deepEqual(evaluateStaticExpression(record('AQAOEQ==', [], [2]), read), {
  value: '-3',
  dynamicReads: 1
});
assert.deepEqual(evaluateStaticExpression(record('AQAAAAUR', ['0.08'], [1]), read), {
  value: '15',
  dynamicReads: 1
});
for (const [probe, reason] of [
  [record('AQAAAAUR', ['0'], [1]), 'zero-divisor'],
  [record('AQAAAAUR', ['7'], [1]), 'nonterminating-decimal'],
  [record('AQAAAAQR', ['NaN'], [1]), 'invalid-constant'],
  [record('AQAAAAQR', ['1e-2'], [1]), 'invalid-constant'],
  [record('AQAR', [], [2147483648]), 'invalid-hash'],
  [record('AQAR', [], [1, 2]), 'unused-operands'],
  [record('AQAR', [], [0]), 'unbound-hash'],
  [record(bytes(1, 1, 17), [], [1]), 'operand-index'],
  [record(bytes(1, 0, 5, 17), [], [1]), 'stack-underflow'],
  [record(bytes(1, 0, 16, 17), [], [1]), 'unknown-opcode'],
  [record(bytes(1, 0), [], [1]), 'missing-terminator'],
  [record(bytes(1, 0, 17, 0), [], [1]), 'trailing-instructions'],
  [record(bytes(1, 0, 1, 0, 17), [], [1]), 'terminal-stack']
] as const) {
  assert.equal((evaluateStaticExpression(probe, read) as Raw).reason, reason);
}

const worktree = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const root = path.resolve(worktree, process.env.HSR_DATA_ROOT ?? '../TurnBasedGameData');
const [monsters, skills, templates] = await Promise.all([
  readTable<Raw>(root, 'MonsterConfig'),
  readTable<Raw>(root, 'MonsterSkillConfig'),
  readTable<Raw>(root, 'MonsterTemplateConfig')
]);
const ability = (name: string) => readRaw<Raw>(root, `Config/ConfigAbility/Monster/${name}.json`);

async function binding(monsterIndex: number, monsterId: number) {
  const monster = monsters[monsterIndex];
  assert.equal(monster.MonsterID, monsterId);
  const template = templates.find((row) => row.MonsterTemplateID === monster.MonsterTemplateID);
  assert.ok(template?.JsonConfig);
  const character = await readRaw<Raw>(root, template.JsonConfig);
  const floats = character.DynamicValues.Floats;
  const params = triggerParams(
    skills.filter((skill) => monster.SkillList.includes(skill.SkillID)),
    monster
  );
  const fromHash = (hash: number) => resolveSkillValue(record('AQAR', [], [hash]), params, floats);
  return { fromHash, character, params };
}

const am = await binding(2544, 8012146);
const reverse = (await ability('Monster_AML_Boss_00_Part1_Ability_IF')).AbilityList[3].OnStart[8]
  .TaskList[1].AttackProperty.DamagePercentage;
assert.equal(reverse.PostfixExpr.OpCodes, 'AAABAAQR');
assert.equal(am.fromHash(-1152209713), '1.2');
assert.deepEqual(evaluateStaticExpression(reverse, am.fromHash), {
  value: '0.6',
  dynamicReads: 1
});

const argenti = await binding(1420, 3024013);
const fraction = (await ability('Monster_W2_Argenti_00_Ability_IF')).AbilityList[9].OnStart[7]
  .TaskList[1].TaskList[0].TaskList[5].AttackProperty.DamagePercentage;
assert.equal(fraction.PostfixExpr.OpCodes, 'AQAAAAUR');
assert.deepEqual(evaluateStaticExpression(fraction, argenti.fromHash), {
  value: '0.625',
  dynamicReads: 1
});

const heavenly = await binding(2042, 5022020);
const twoParams = (await ability('Monster_XP_Elite02_03_Ability')).AbilityList[4]
  .TaskListTemplate[4].TaskList[0].TaskList[0].AttackProperty.DamagePercentage;
assert.equal(twoParams.PostfixExpr.OpCodes, 'AQABAQQR');
assert.deepEqual(evaluateStaticExpression(twoParams, heavenly.fromHash), {
  value: '0.35',
  dynamicReads: 2
});

const soldier = await binding(88, 1002040);
const soldierAbility = await ability('Monster_W1_Soldier01_00_Ability');
const applied = soldierAbility.AbilityList[1].OnStart[4];
const argument = evaluateStaticExpression(
  applied.DynamicValues.MDF_PropertyValue,
  soldier.fromHash
);
assert.deepEqual(argument, { value: '0.5', dynamicReads: 1 });
const defence =
  soldierAbility.GlobalModifiers.Monster_W1_Soldier01_00_DefenceRatioDown._CallbackList[0]
    .CallbackConfig[0];
assert.equal(defence.Property, 'DefenceAddedRatio');
assert.equal(defence.PropertyValue.PostfixExpr.OpCodes, 'AAABAAMR');
assert.ok('value' in argument);
assert.deepEqual(
  evaluateStaticExpression(defence.PropertyValue, (hash) =>
    hash === candidateDynamicHash('MDF_PropertyValue') ? argument.value : undefined
  ),
  { value: '-0.5', dynamicReads: 1 }
);

const claymore = await binding(1566, 4013010);
const shared = (await ability('Monster_W4_Claymore_00_Ability')).AbilityList[8].OnStart;
assert.equal(shared[4].TaskList[5].DynamicKey, 'SummonCount');
assert.equal(shared[5].DynamicKey, 'TargetCount');
const shareRatio = shared[7].AttackProperty.DamagePercentage;
assert.equal(shareRatio.PostfixExpr.OpCodes, 'AQABAQECBAIBAwUR');
assert.deepEqual(evaluateStaticExpression(shareRatio, claymore.fromHash), {
  reason: 'unbound-hash',
  hash: candidateDynamicHash('SummonCount')
});
const tryRuntime = (summonCount: string, targetCount: string) =>
  evaluateStaticExpression(shareRatio, (hash) => {
    if (hash === candidateDynamicHash('SummonCount')) return d(summonCount);
    if (hash === candidateDynamicHash('TargetCount')) return d(targetCount);
    return claymore.fromHash(hash);
  });
assert.deepEqual(tryRuntime('1', '4'), { value: '4', dynamicReads: 4 });
assert.deepEqual(tryRuntime('1', '3'), { reason: 'nonterminating-decimal' });

const nikadory = await binding(1597, 4014012);
const nikadoryFT = await binding(1611, 4014018);
const nikadoryAbilities = (await ability('Monster_W4_Nikadory_00_Ability')).AbilityList;
const hearse = monsters.flatMap((monster, index) =>
  monster.MonsterTemplateID === 4014012 ? [{ monster, index }] : []
);
const adjacentCount = new Set<string>();
for (const [phase, writeIndex, loopCount] of [
  [9, 15, '4'],
  [25, 16, '9']
] as const) {
  const skillId = phase === 9 ? 401401207 : 401401208;
  const skill = skills.find((row) => row.SkillID === skillId);
  for (const { monster, index } of hearse) {
    if (!monster.SkillList.includes(skillId)) continue;
    const context = await binding(index, monster.MonsterID);
    const entry = context.character.SkillList.find(
      (row: Raw) => row.Name === skill?.SkillTriggerKey
    );
    assert.equal(entry?.EntryAbility, nikadoryAbilities[phase - 1].Name);
    assert.equal(
      nikadoryAbilities[phase - 1].OnStart[0].AbilityName.Value,
      nikadoryAbilities[phase].Name
    );
    const read = candidateDynamicHash('Skill04Count');
    assert.deepEqual(
      evaluateAdjacentWrite(nikadoryAbilities[phase].OnStart[writeIndex], read, context.fromHash),
      { value: loopCount, dynamicReads: 1, scope: 'inferred' }
    );
    adjacentCount.add(`4014012:${monster.MonsterID}:${skillId}`);
  }
  const tasks = nikadoryAbilities[phase].OnStart;
  const first = tasks[writeIndex - 1];
  assert.equal(first.MaxLoopCount.FixedValue.Value, '1');
  const write = tasks[writeIndex];
  const loop = tasks[writeIndex + 1];
  assert.equal(write.DynamicKey.Value, 'Skill04Count');
  const hash = candidateDynamicHash('Skill04Count');
  assert.deepEqual(evaluateStaticExpression(loop.MaxLoopCount, nikadory.fromHash), {
    reason: 'unbound-hash',
    hash
  });
  assert.deepEqual(evaluateAdjacentWrite(write, hash, nikadory.fromHash), {
    value: loopCount,
    dynamicReads: 1,
    scope: 'inferred'
  });
  assert.equal(
    (
      evaluateAdjacentWrite(
        { ...write, ContextScope: 'TargetEntity' },
        hash,
        nikadory.fromHash
      ) as Raw
    ).reason,
    'unsupported-write-scope'
  );
  const branch = tasks[writeIndex - 2];
  assert.equal(branch.Predicate.ModifierName.Value, 'MMonster_W4_Nikadory_00_FT_SpecialAction');
  const damageHash = candidateDynamicHash('Skill04Damage');
  assert.deepEqual(evaluateAdjacentWrite(branch.FailedTaskList[0], damageHash, nikadory.fromHash), {
    value: '0.9',
    dynamicReads: 1,
    scope: 'inferred'
  });
  assert.deepEqual(
    evaluateAdjacentWrite(branch.SuccessTaskList[0], damageHash, nikadory.fromHash),
    { reason: 'unbound-hash', hash: -224013915 }
  );
  assert.deepEqual(
    evaluateAdjacentWrite(branch.SuccessTaskList[0], damageHash, nikadoryFT.fromHash),
    {
      value: '0.6',
      dynamicReads: 1,
      scope: 'inferred'
    }
  );
}
assert.equal(adjacentCount.size, 6);
console.log('Local loop bound fixtures across template 4014012:', [...adjacentCount].sort());
console.log('Expression fixtures and pinned enemy configuration cases passed.');
