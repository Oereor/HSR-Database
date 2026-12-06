import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Enemy } from '../../src/lib/domain/types';
import { getEnemySkillsForMonster } from '../../src/lib/domain/enemy-view';
import { getEnemyDetail } from '../../src/lib/server/enemies';
import { generatedRoot } from '../../scripts/data/paths';
import { assertEnemyArtifact } from '../../scripts/data/validation/enemies';
import { assertEnemySkillNumericParity } from '../../scripts/data/enemy-skill-energy-audit';
import { parseDecimal } from '../../scripts/data/decimal';

async function page(locale: 'zh-CN' | 'en', id: string) {
  return JSON.parse(
    await readFile(
      path.join(generatedRoot, 'views', locale, 'details', 'enemies', `${id}.json`),
      'utf8'
    )
  ) as Enemy;
}

async function skill(locale: 'zh-CN' | 'en', enemyId: string, monsterId: string, skillId: string) {
  return getEnemySkillsForMonster(await page(locale, enemyId), monsterId).find(
    (candidate) => candidate.id === skillId
  );
}

describe('enemy skill page projection', () => {
  it('checks bounce candidate parity and rejects unpaired or invalid numeric payloads', async () => {
    const chinese = await page('zh-CN', '4014018');
    const english = await page('en', '4014018');
    const binding = english.monsters
      .find(({ monsterId }) => monsterId === '4014018')!
      .skills.find(({ id }) => id === '401401807')!;
    assertEnemyArtifact(english, '4014018');
    assertEnemySkillNumericParity([chinese], [english]);
    const [standard, special] = binding.detail!.bounce!;
    expect(standard.damage?.initial.ratio).toBe('1.2');
    expect(special.damage?.initial.ratio).toBe('0.6');
    special.attackCount = 8;
    expect(() => assertEnemySkillNumericParity([chinese], [english])).toThrow('401401807');
    special.attackCount = 1;
    expect(() => assertEnemyArtifact(english, '4014018')).toThrow('invalid numeric details');
  });

  it('validates energy on each concrete binding and compares it between locales', async () => {
    const chinese = await page('zh-CN', '2023021');
    const english = await page('en', '2023021');
    assertEnemyArtifact(chinese, '2023021');
    assertEnemyArtifact(english, '2023021');
    const entry = english.monsters
      .find(({ monsterId }) => monsterId === '2023021')!
      .skills.find(({ id }) => id === '202302104')!;
    expect(entry.detail?.hitEnergy).toEqual({
      kind: 'cast',
      rows: [{ target: 'all', value: '4.4' }]
    });
    assertEnemySkillNumericParity([chinese], [english]);
    entry.detail!.hitEnergy = {
      kind: 'cast',
      rows: [{ target: 'all', value: parseDecimal('4.5') }]
    };
    expect(() => assertEnemySkillNumericParity([chinese], [english])).toThrow(
      '2023021:2023021:202302104'
    );
    entry.detail!.hitEnergy.rows[0].value = parseDecimal('0');
    expect(() => assertEnemyArtifact(english, '2023021')).toThrow('invalid numeric details');
    entry.detail!.hitEnergy.rows[0].value = parseDecimal('4.4');
    Object.assign(entry.detail!.hitEnergy.rows[0], { SPHitRatio: { PostfixExpr: {} } });
    expect(() => assertEnemyArtifact(english, '2023021')).toThrow('invalid skill binding');
  });

  it('projects independent effects with consistent units and without task fields', async () => {
    for (const locale of ['zh-CN', 'en'] as const) {
      const detail = (await skill(locale, '3002010', '3002010', '300201001'))?.detail;
      expect(detail?.energyChanges).toEqual([
        { kind: 'recovery', target: 'primary', unit: 'max-energy-ratio', value: '0.5' }
      ]);
      expect(JSON.stringify(detail)).not.toMatch(
        /SPHitBase|SPHitRatio|HitSplitRatio|ModifySP|PostfixExpr/
      );
    }
  });

  it('keeps concrete Monster damage overrides under a shared definition', async () => {
    for (const locale of ['zh-CN', 'en'] as const) {
      const base = await page(locale, '1002030');
      const defaultSkill = getEnemySkillsForMonster(base, '1002030').find(
        ({ id }) => id === '100203001'
      )!;
      const variantSkill = getEnemySkillsForMonster(base, '100203026').find(
        ({ id }) => id === '100203001'
      )!;
      expect(defaultSkill.name).toBe(variantSkill.name);
      expect(defaultSkill.description).toBe(variantSkill.description);
      expect(defaultSkill.detail?.damage).toEqual([
        { target: 'primary', multipliers: ['1.3'], scaling: 'attack' },
        { target: 'adjacent', multipliers: ['1'], scaling: 'attack' }
      ]);
      expect(variantSkill.detail?.damage?.[0].multipliers).toEqual(['1']);
    }
  });

  it('localizes optional application identity while retaining numeric chance', async () => {
    const names: string[] = [];
    for (const locale of ['zh-CN', 'en'] as const) {
      const application = (await skill(locale, '3003051', '3003051', '300305101'))?.detail
        ?.statusEffects?.[0];
      expect(application).toMatchObject({
        statusId: '230030501',
        target: 'primary',
        baseChance: '1'
      });
      expect(application?.name).toBeTruthy();
      expect(application?.name).not.toContain(application!.statusId);
      names.push(application!.name!);
    }
    expect(names[0]).not.toBe(names[1]);
  });

  it('validates status association and compares all numeric fields across locales', async () => {
    const zh = await page('zh-CN', '3003051');
    const en = await page('en', '3003051');
    assertEnemyArtifact(en, '3003051');
    assertEnemySkillNumericParity([zh], [en]);
    const binding = en.monsters
      .find(({ monsterId }) => monsterId === '300305101')!
      .skills.find(({ id }) => id === '300305101')!;
    const [wind, shock] = binding.detail!.statusEffects!;
    expect(wind.name).toBeTruthy();
    expect(wind.alternative).toBe(shock.alternative);
    wind.periodicDamage![0].ratio = parseDecimal('0.91');
    expect(() => assertEnemySkillNumericParity([zh], [en])).toThrow('3003051:300305101:300305101');
    shock.key = wind.key;
    expect(() => assertEnemyArtifact(en, '3003051')).toThrow('invalid numeric details');
  });

  it('projects Kafka damage and anonymous probabilities without exposing parser data', async () => {
    for (const locale of ['zh-CN', 'en'] as const) {
      const first = (await skill(locale, '2004010', '2004010', '200401001'))?.detail;
      const control = (await skill(locale, '2004010', '2004010', '200401004'))?.detail;
      expect(first?.statusEffects).toMatchObject([{ target: 'primary', baseChance: '1' }]);
      expect(first?.damage).toEqual([
        { target: 'primary', multipliers: ['2.5'], scaling: 'attack' }
      ]);
      expect(control?.statusEffects).toMatchObject([{ target: 'primary', baseChance: '1.2' }]);
      expect(control?.actionShifts).toEqual([{ kind: 'advance', ratio: '1', target: 'primary' }]);
      expect(JSON.stringify([first, control])).not.toMatch(
        /MCommon_|AQAAAAQR|DynamicHash|ReadInfo|ModifierName/
      );
    }
  });

  it('projects unlabelled and multi-value candidates in both locales', async () => {
    for (const locale of ['zh-CN', 'en'] as const) {
      expect((await skill(locale, '4014018', '4014018', '401401802'))?.detail?.damage).toEqual([
        { multipliers: ['0.9', '1.1', '1.8', '2.2'], scaling: 'attack' }
      ]);
      expect((await skill(locale, '4014018', '4014018', '401401803'))?.detail?.damage).toEqual([
        { target: 'primary', multipliers: ['1.8', '3.6'], scaling: 'attack' }
      ]);
      expect(
        (await skill(locale, '4064012', '4064012', '406401204'))?.detail?.damage?.[0].multipliers
      ).toEqual(['6']);
    }
  });

  it('keeps action shifts, target roles and general summon relations', async () => {
    expect((await skill('zh-CN', '1022010', '1022010', '102201001'))?.detail?.actionShifts).toEqual(
      [{ kind: 'delay', ratio: '0.5', target: 'primary' }]
    );
    expect(
      (await skill('zh-CN', '4013010', '4013010', '401301001'))?.detail?.damage?.[0].target
    ).toBe('each-swept');
    expect(
      (await skill('zh-CN', '4064012', '4064012', '406401207'))?.detail?.damage?.map(
        ({ target }) => target
      )
    ).toEqual(['other-marked', 'marked']);
    expect((await skill('zh-CN', '1004020', '1004020', '100402005'))?.detail).toBeUndefined();
    const english = await getEnemyDetail('en', '8034010');
    expect(
      english.monsters.find(({ monsterId }) => monsterId === '8034010')?.summons
    ).toContainEqual(
      expect.objectContaining({
        monsterId: '8032030',
        href: '/en/enemies/8032030/?monster=8032030'
      })
    );
  });

  it('validates direct healing and detects cross-locale scaling drift on the concrete binding', async () => {
    const chinese = await page('zh-CN', '1012010');
    const english = await page('en', '1012010');
    const binding = english.monsters
      .find(({ monsterId }) => monsterId === '1012010')!
      .skills.find(({ id }) => id === '101201002')!;
    const [healing] = binding.detail!.healing!;
    expect(healing).toEqual({ target: 'enemy-team', ratio: '0.25', scaling: 'caster-max-hp' });
    assertEnemyArtifact(english, '1012010');
    assertEnemySkillNumericParity([chinese], [english]);
    healing.scaling = 'target-max-hp';
    expect(() => assertEnemySkillNumericParity([chinese], [english])).toThrow('101201002');
    binding.detail!.healing!.push({ ...healing });
    assertEnemyArtifact(english, '1012010');
    binding.detail!.healing!.push({
      target: healing.target,
      scaling: 'target-max-hp',
      ratio: parseDecimal('-0.25')
    });
    expect(() => assertEnemyArtifact(english, '1012010')).toThrow('invalid numeric details');
  });

  it('preserves order, omits absent detail, and rejects broken references', async () => {
    const projected = await page('zh-CN', '1002030');
    const monster = projected.monsters.find(({ monsterId }) => monsterId === '1002030')!;
    expect(getEnemySkillsForMonster(projected, monster.monsterId).map(({ id }) => id)).toEqual(
      monster.skills.map(({ id }) => id)
    );
    expect(() => getEnemySkillsForMonster(projected, 'missing')).toThrow('缺少 Monster');
    expect(() =>
      getEnemySkillsForMonster(
        {
          ...projected,
          skillDefinitions: projected.skillDefinitions.filter(
            ({ id }) => id !== monster.skills[0].id
          )
        },
        monster.monsterId
      )
    ).toThrow('未知技能定义');
    const noDetailPage = await page('zh-CN', '8002050');
    const withoutDetail = getEnemySkillsForMonster(noDetailPage, noDetailPage.defaultMonsterId);
    expect(withoutDetail.length).toBeGreaterThan(0);
    expect(withoutDetail.every((entry) => !Object.hasOwn(entry, 'detail'))).toBe(true);
    for (const skill of getEnemySkillsForMonster(projected, monster.monsterId))
      expect(JSON.stringify(skill.detail ?? {})).not.toMatch(
        /DynamicHash|ReadInfo|AbilityList|ModifierName|OnStart|Camera|Predicate|AIPath/
      );
  });
});
