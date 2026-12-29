import { syntheticGameLabels } from '../helpers/game-label-fixture';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, it } from 'vitest';
import type { CharacterDomain, NeutralSkillVariant } from '../../src/lib/domain/neutral.js';
import type { Character } from '../../src/lib/domain/types.js';
import {
  gameLabelElements,
  gameLabelProperties,
  gameLabelRelicSlots
} from '../../src/lib/domain/game-labels.js';
import { createTextResolver, loadTextMap } from '../../scripts/data/localization.js';
import { readCharacterSkillTag } from '../../scripts/data/domain/character.js';
import { textSource } from '../../scripts/data/domain/shared.js';
import {
  projectCharacter,
  projectSpecialEnergyName
} from '../../scripts/data/projection/character.js';
import {
  projectCharacterSkillTag,
  type CharacterSkillTagDiagnostic
} from '../../scripts/data/projection/character-skill-tag.js';
import {
  assertGameLabels,
  gameLabelSourceTables,
  projectGameLabels
} from '../../scripts/data/projection/game-labels.js';
import { projectStatusName } from '../../scripts/data/projection/enemy.js';
import { readTable } from '../../scripts/data/raw.js';
import {
  auditRoot,
  generatedRoot,
  resolveDataRoot,
  sourceCommit
} from '../../scripts/data/paths.js';

const support = '12601813654230214900';
const mazeAttack = '16752756560315677817';
const source = (hash: string) => textSource({ Hash: hash })!;
const skill = {
  id: '1001',
  source: 'avatar',
  category: 'skill',
  nameSource: source('1'),
  typeSource: source('2'),
  order: 0,
  levels: [{ level: 1, params: [], descriptionSource: source('1') }],
  combatLevels: [{ level: 1, effectCode: 'Support', tagSource: source(support) }],
  extraEffectIds: []
} satisfies NeutralSkillVariant;
const domain: CharacterDomain = {
  id: '1001',
  pathCode: 'Warrior',
  elementCode: 'Physical',
  rarity: 4,
  stats: { minLevel: 1, maxLevel: 1, defaultLevel: 1, stages: [] },
  naming: { avatarName: source('1') },
  pathNameSource: source('1'),
  elementNameSource: source('1'),
  assetKeys: {},
  equipmentRecommendation: {
    lightConeIds: [],
    cavernSetIds: [],
    planarSetIds: [],
    mainStatOptions: [],
    subStatPropertyTypes: []
  },
  profiles: {
    base: {
      energy: { kind: 'standard', max: 100 },
      skills: [skill],
      traces: [],
      eidolons: [],
      seriesSkills: [],
      exEidolons: [],
      specialEffects: []
    }
  }
};

it.each([
  ['4.7', 'zh-CN', 'CHS', '辅助'],
  ['4.8', 'zh-CN', 'CHS', '辅助'],
  ['4.7', 'en', 'EN', 'Support'],
  ['4.8', 'en', 'EN', 'Assist']
] as const)(
  'projects %s %s labels from unchanged refs and semantics',
  async (version, locale, textMapCode, label) => {
    const category = 'Official category ' + version;
    const resolver = await createTextResolver(
      { locale, textMapCode },
      { '1': 'Fixture', '2': category, [support]: label }
    );
    const context = {
      locale,
      resolver,
      extraEffectsById: new Map(),
      skillCategoryLabels: syntheticGameLabels(locale).skillCategories
    };
    const [card] = projectCharacter(domain, context).profiles.base.skillCards;
    expect(card).toMatchObject({
      category: 'skill',
      displayLabel: category,
      variants: [
        { type: category, combatMeta: { effect: { code: 'Support', label, known: true } } }
      ]
    });

    const synthetic = structuredClone(domain);
    synthetic.profiles.base.skills.push({ ...skill, id: '1002', typeSource: source(support) });
    expect(
      projectCharacter(synthetic, {
        ...context,
        skillCategoryLabels: { ...context.skillCategoryLabels, skill: 'Combined fixture' }
      }).profiles.base.skillCards[0].displayLabel
    ).toBe('Combined fixture');
  }
);

it('distinguishes absent fields, empty values and unknown SkillTag hashes', async () => {
  const resolver = await createTextResolver(
    { locale: 'en', textMapCode: 'EN' },
    { '1': '', '2': 'New technique' }
  );
  const diagnostics: CharacterSkillTagDiagnostic[] = [];
  const project = (effectCode: string, ref: unknown) =>
    projectCharacterSkillTag(
      skill,
      {
        level: 7,
        effectCode,
        ...readCharacterSkillTag(ref, 'AvatarSkillConfigLD', skill.id, 7)
      },
      resolver,
      {},
      (entry) => diagnostics.push(entry)
    );
  for (const ref of [undefined, {}, { Hash: '1' }, { Hash: mazeAttack }])
    expect(project('MazeAttack', ref)).toBe('Technique Attack');
  expect(project('MazeAttack', { Hash: '2' })).toBe('New technique');
  expect(project('FutureEffect', undefined)).toBe('FutureEffect');
  expect(project('FutureEffect', { Hash: '2' })).toBe('New technique');
  expect(() => project('MazeAttack', { Hash: '3' })).toThrow(
    /AvatarSkillConfigLD\.1001:7\.SkillTag.*ref=3/
  );
  expect(() => project('Support', { Hash: '1' })).toThrow(/empty locale TextMap value/);
  expect(() => project('Support', { Hash: 3 })).toThrow(/invalid text reference/);
  expect(diagnostics.slice(0, 4).map(({ status }) => status)).toEqual([
    'absent',
    'empty-source',
    'empty',
    'missing'
  ]);
  expect(diagnostics[3]).toMatchObject({
    table: 'AvatarSkillConfigLD',
    skillId: '1001',
    reference: mazeAttack,
    level: 7,
    locale: 'en',
    visibility: 'emitted',
    fallback: 'Technique Attack'
  });
});

it('updates dictionary labels and status-based names with the same source references', async () => {
  const tables = {
    ...Object.fromEntries(
      await Promise.all(
        gameLabelSourceTables.map(async (table) => [
          table,
          await readTable(resolveDataRoot(), table)
        ])
      )
    ),
    AtlasConfig: [
      { ID: 1, Name: { Hash: '1' } },
      { ID: 2, Name: { Hash: '18446744073709551611' } }
    ],
    GuideChallengeTab: [
      { GuideType: 'ChallengeStory', Name: { Hash: '18446744073709551614' } },
      { GuideType: 'ChallengeBoss', Name: { Hash: '18446744073709551613' } },
      { GuideType: 'ChallengePeak', Name: { Hash: '18446744073709551612' } }
    ],
    RelicBaseType: gameLabelRelicSlots.map((Type) => ({ Type, BaseTypeText: { Hash: '1' } })),
    DamageType: gameLabelElements.map((ID) => ({
      ID: ID === 'Lightning' ? 'Thunder' : ID,
      DamageTypeName: { Hash: '2' }
    })),
    AvatarPropertyConfig: gameLabelProperties.map((PropertyType) => ({
      PropertyType,
      PropertyName: { Hash: '3' }
    }))
  };
  for (const [locale, textMapCode] of [
    ['en', 'EN'],
    ['zh-CN', 'CHS']
  ] as const) {
    const values: Record<string, string> = {
      '1': locale + ' slot',
      '2': locale + ' element',
      '3': locale + ' property',
      '4': locale + ' resource',
      '5': locale + ' status',
      '13762152268003403075': locale + ' recommended types',
      '18446744073709551614': locale + ' replacement mode',
      '18446744073709551611': locale + ' atlas label'
    };
    const textMap = new Proxy(values, {
      get(target, key) {
        return typeof key === 'string' && /^\d+$/.test(key)
          ? (target[key] ?? (key === '6' ? undefined : `${locale} ${key}`))
          : Reflect.get(target, key);
      }
    });
    const resolver = await createTextResolver({ locale, textMapCode }, textMap);
    const labels = projectGameLabels(tables, resolver);
    assertGameLabels(labels, locale);
    expect(labels.endgameModes.pf).toBe(locale + ' replacement mode');
    expect(labels.terms.enemyCreatures).toBe(locale + ' atlas label');
    expect(labels.terms.recommendedTypes).toBe(locale + ' recommended types');
    expect(new Set(Object.values(labels.relicSlots))).toEqual(new Set([locale + ' slot']));
    expect(new Set(Object.values(labels.elements))).toEqual(new Set([locale + ' element']));
    expect(new Set(Object.values(labels.properties))).toEqual(new Set([locale + ' property']));
    expect(projectSpecialEnergyName({ id: '100140810', nameSource: source('4') }, resolver)).toBe(
      locale + ' resource'
    );
    const statuses = {
      resolver,
      extraEffectsById: new Map(),
      statusNamesById: new Map([['1', source('5')]])
    };
    expect(projectStatusName('1', statuses)).toBe(locale + ' status');
    expect(projectStatusName('2', statuses)).toBe('');
    expect(() =>
      projectSpecialEnergyName({ id: '100140810', nameSource: source('6') }, resolver)
    ).toThrow(/localization missing/);
    expect(() => projectGameLabels({ ...tables, GuideChallengeTab: [] }, resolver)).toThrow(
      /GuideChallengeTab.*localization absent/
    );
    expect(() =>
      projectGameLabels({ ...tables, AtlasConfig: [{ ID: 2, Name: { Hash: '6' } }] }, resolver)
    ).toThrow(/AtlasConfig\.2\.Name.*localization missing/);
    expect(resolver.getLocalizationHealth().entries).toContainEqual(
      expect.objectContaining({
        status: 'missing',
        locale,
        source: { entity: 'AtlasConfig', id: '2', field: 'Name' },
        disposition: expect.objectContaining({ requirement: 'required', fallbackUsed: false })
      })
    );
    expect(resolver.getLocalizationHealth().entries).toContainEqual(
      expect.objectContaining({
        status: 'missing',
        locale,
        source: { entity: 'AvatarStatusConfig', id: '100140810', field: 'StatusName' },
        disposition: expect.objectContaining({ requirement: 'required', fallbackUsed: false })
      })
    );
    expect(resolver.getLocalizationHealth().entries).toContainEqual(
      expect.objectContaining({
        status: 'absent',
        source: { entity: 'enemy-status', id: '2', field: 'StatusName' }
      })
    );
  }
});

it('checks every 4.8 Support-tagged ID against both TextMaps and audits hidden exceptions', async () => {
  const root = resolveDataRoot();
  const specs = [
    ['AvatarSkillConfig', 67, 'avatar'],
    ['AvatarSkillConfigLD', 2, 'avatar'],
    ['AvatarServantSkillConfig', 23, 'memosprite']
  ] as const;
  const tables = await Promise.all(specs.map(([table]) => readTable(root, table)));
  const exactPin = sourceCommit(root) === '1d1c113d09a6087123687227eb37ebff699fff5f';
  const audit = JSON.parse(await readFile(path.join(auditRoot, 'latest.json'), 'utf8')) as {
    localeAudits: Record<string, { skillTags: CharacterSkillTagDiagnostic[] }>;
  };
  for (const [locale, textMapCode] of [
    ['zh-CN', 'CHS'],
    ['en', 'EN']
  ] as const) {
    const textMap = await loadTextMap(root, textMapCode);
    const resolver = await createTextResolver({ locale, textMapCode }, textMap);
    for (const [index, [table, count, skillSource]] of specs.entries()) {
      const supportRows = tables[index].filter((row) => row.SkillEffect === 'Support');
      if (exactPin) expect(new Set(supportRows.map((row) => row.SkillID)).size).toBe(count);
      for (const row of supportRows) {
        const id = String(row.SkillID);
        const level = Number(row.Level ?? 1);
        const combat = {
          level,
          effectCode: 'Support',
          ...readCharacterSkillTag(row.SkillTag, table, id, level)
        };
        const ref = combat.tagSource?.ref;
        expect(ref?.kind, id).toBe('hash');
        if (ref?.kind !== 'hash') continue;
        if (exactPin) expect(ref.hash, id).toBe(support);
        expect(
          projectCharacterSkillTag(
            { id, source: skillSource, visibility: row.HideInUI === true ? 'hidden' : 'visible' },
            combat,
            resolver
          ),
          id
        ).toBe(textMap[ref.hash]);
      }
    }
    if (!exactPin) continue;
    for (const [owner, id, reference, table] of [
      ['1213', '121309', '18366447283490269831', 'AvatarSkillConfig'],
      ['1015', '101509', '6680517019671122872', 'AvatarSkillConfigLD']
    ] as const) {
      const character = JSON.parse(
        await readFile(
          path.join(generatedRoot, 'views', locale, 'details', 'characters', owner + '.json'),
          'utf8'
        )
      ) as Character;
      expect(
        character.profiles.base.skillCards.flatMap(({ variants }) =>
          variants.map((variant) => variant.id)
        )
      ).not.toContain(id);
      expect(audit.localeAudits[locale].skillTags).toContainEqual(
        expect.objectContaining({
          table,
          skillId: id,
          reference,
          visibility: 'hidden',
          effectCode: 'Enhance',
          label: textMap[reference]
        })
      );
    }
  }
}, 30_000);
