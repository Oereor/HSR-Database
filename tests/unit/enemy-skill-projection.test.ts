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

async function artifactWithNumericFixture() {
  const artifact = await page('en', '1002030');
  const monster = artifact.monsters.find(
    ({ monsterId }) => monsterId === artifact.defaultMonsterId
  );
  const binding = monster?.skills[0];
  if (!binding)
    throw new Error('Projection fixture requires a visible skill on the default Monster');
  const application = {
    baseChance: parseDecimal('1.2'),
    statusId: '123',
    target: 'primary' as const,
    name: 'Synthetic status'
  };
  const effect = {
    key: 's1',
    target: 'primary' as const,
    statusId: '123',
    layers: { max: 3 },
    periodicDamage: [
      { element: 'Wind' as const, fixed: parseDecimal('5'), granularity: 'per-tick' as const }
    ]
  };
  const detail = { applications: [application], statusEffects: [effect] };
  binding.detail = detail;
  return { artifact, binding, detail, application, effect };
}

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
  it('admits unbounded nonnegative chances and rejects invalid applications and retired fields', async () => {
    const { artifact, binding, detail, application, effect } = await artifactWithNumericFixture();
    const validate = () => assertEnemyArtifact(artifact, '1002030');
    expect(validate).not.toThrow();
    binding.detail = { applications: [{ baseChance: parseDecimal('0') }] };
    expect(validate).not.toThrow();
    for (const invalid of [
      { applications: [{ ...application, baseChance: 'unknown' }] },
      { applications: [{ ...application, baseChance: '-0.2' }] },
      { applications: [{ ...application, statusId: 'not-an-id' }] },
      { applications: [{ ...application, target: 'unbound' }] },
      { applications: [{ baseChance: '1', name: 'Orphaned name' }] },
      { applications: [{ ...application, source: 'build-only' }] },
      { statusEffects: [{ ...effect, condition: { kind: 'primary-shocked' } }] },
      { statusEffects: [{ ...effect, layers: { definitionMax: 3, applicationMax: 2 } }] },
      {
        statusEffects: [
          {
            ...effect,
            periodicDamage: [{ ...effect.periodicDamage[0], completeness: 'attack-component' }]
          }
        ]
      },
      { numericDiagnostics: ['ignored expression'] },
      { diagnostics: ['ignored expression'] }
    ]) {
      binding.detail = Object.assign({}, detail, invalid);
      expect(validate, JSON.stringify(invalid)).toThrow(/invalid (numeric details|skill binding)/);
    }
  });

  it('ignores localized text and object key order while preserving candidate order', async () => {
    const { artifact, binding, application, effect } = await artifactWithNumericFixture();
    binding.detail = {
      applications: [application, { baseChance: parseDecimal('0.5'), target: 'adjacent' }],
      statusEffects: [effect]
    };
    const other = structuredClone(artifact);
    const otherBinding = other.monsters
      .find(({ monsterId }) => monsterId === artifact.defaultMonsterId)!
      .skills.find(({ id }) => id === binding.id)!;
    otherBinding.detail!.statusEffects = [
      {
        name: 'Another synthetic status',
        layers: effect.layers,
        periodicDamage: effect.periodicDamage,
        target: effect.target,
        statusId: effect.statusId,
        key: effect.key
      }
    ];
    otherBinding.detail!.applications![0].name = 'Different synthetic wording';
    expect(() => assertEnemySkillNumericParity([artifact], [other])).not.toThrow();
    otherBinding.detail!.applications!.reverse();
    expect(() => assertEnemySkillNumericParity([artifact], [other])).toThrow(binding.id);
  });

  it('checks bounce candidate parity and rejects unpaired or invalid numeric payloads', async () => {
    const chinese = await page('zh-CN', '4014018');
    const english = await page('en', '4014018');
    const binding = english.monsters
      .find(({ monsterId }) => monsterId === '4014018')!
      .skills.find(({ id }) => id === '401401807')!;
    assertEnemyArtifact(english, '4014018');
    assertEnemySkillNumericParity([chinese], [english]);
    const special = binding.detail?.bounce?.find(({ condition }) => condition === 'special-action');
    if (!special?.damage)
      throw new Error('FT projection fixture no longer has special-action damage');
    special.attackCount += 1;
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
    expect(entry.detail?.hitEnergy).toMatchObject({
      kind: 'cast',
      rows: [{ target: 'all', value: expect.stringMatching(/^\d+(?:\.\d+)?$/) }]
    });
    assertEnemySkillNumericParity([chinese], [english]);
    const hit = entry.detail!.hitEnergy!;
    if (hit.kind !== 'cast')
      throw new Error('Energy projection fixture no longer has cast hit energy');
    const before = hit.rows[0].value;
    hit.rows[0].value = parseDecimal('999999');
    expect(() => assertEnemySkillNumericParity([chinese], [english])).toThrow(
      '2023021:2023021:202302104'
    );
    hit.rows[0].value = parseDecimal('0');
    expect(() => assertEnemyArtifact(english, '2023021')).toThrow('invalid numeric details');
    hit.rows[0].value = before;
    Object.assign(hit.rows[0], { SPHitRatio: { PostfixExpr: {} } });
    expect(() => assertEnemyArtifact(english, '2023021')).toThrow('invalid skill binding');
  });

  it('projects independent effects with consistent units and without task fields', async () => {
    for (const locale of ['zh-CN', 'en'] as const) {
      const detail = (await skill(locale, '3002010', '3002010', '300201001'))?.detail;
      expect(detail?.energyChanges).toMatchObject([
        { kind: 'recovery', target: 'primary', unit: 'max-energy-ratio' }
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
      const damage = (skill: typeof defaultSkill, target: 'primary' | 'adjacent') =>
        skill.detail?.damage?.find((entry) => entry.target === target);
      const basePrimary = damage(defaultSkill, 'primary');
      const variantPrimary = damage(variantSkill, 'primary');
      expect(basePrimary).toMatchObject({ scaling: 'attack', multipliers: [expect.any(String)] });
      expect(variantPrimary).toMatchObject({
        scaling: 'attack',
        multipliers: [expect.any(String)]
      });
      expect(variantPrimary?.multipliers).not.toEqual(basePrimary?.multipliers);
      expect(damage(defaultSkill, 'adjacent')).toMatchObject({ scaling: 'attack' });
      expect(damage(variantSkill, 'adjacent')).toEqual(damage(defaultSkill, 'adjacent'));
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
    wind.periodicDamage![0].ratio = parseDecimal('999999');
    expect(() => assertEnemySkillNumericParity([zh], [en])).toThrow('3003051:300305101:300305101');
    shock.key = wind.key;
    expect(() => assertEnemyArtifact(en, '3003051')).toThrow('invalid numeric details');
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
    expect(healing).toMatchObject({ target: 'enemy-team', scaling: 'caster-max-hp' });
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
