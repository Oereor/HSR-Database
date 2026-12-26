import {
  gameLabelElements,
  gameLabelProperties,
  gameLabelRelicSlots
} from '../../src/lib/domain/game-labels';
import { readSignatures } from '../../scripts/data/signatures.js';
import { ENDGAME_SCHEMA_VERSION } from '../../src/lib/domain/endgame.js';
import { CHARACTER_NAMING_POLICY_VERSION } from '../../src/lib/search/name-metadata';
import { DATA_MANIFEST_SCHEMA_VERSION } from '../../src/lib/domain/data-manifest.js';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DataManifest, GeneratedArtifactMetadata } from '../../src/lib/domain/types';
import type { EndgameDatasetByMode, EndgameWaveModel } from '../../src/lib/domain/endgame';
import { computeDataRevision } from '../../scripts/data/generated-artifacts';
import { buildGeneratedRouteInventory } from '../../scripts/data/routes';
import { canonicalJsonDigest } from '../../scripts/data/source-metadata';
import { assertCrossLocaleStructuralParity } from '../../scripts/data/structural-parity';
import { validateBuildInputs } from '../../scripts/data/validation/build-inputs';
import { PLAYER_PROPERTY_SEMANTICS } from '../../src/lib/player/property-semantics';
import {
  buildRatingV2Profiles,
  loadRatingV2Tables,
  ratingV2SourceDigests,
  readRatingV2PolicyInput,
  readRatingV2BenchmarkInput
} from '../../scripts/data/relic-rating-v2';
import { STAT_CATEGORY, WEIGHT_CATEGORIES } from '../../src/lib/relic-score/v2/profile';
import { relicStatSemantics, type RelicStatKey } from '../../src/lib/relic-score/stat-registry';

const temporaryRoots: string[] = [];
const commit = 'a'.repeat(40);
const sourceVersion = 'OSPRODWin4.5.0_fixture';

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

interface Fixture {
  sourceRoot: string;
  generatedRoot: string;
  staticGeneratedRoot: string;
  manifest: DataManifest;
  validate(
    overrides?: Parameters<typeof validateBuildInputs>[0]
  ): ReturnType<typeof validateBuildInputs>;
  rewrite(logicalPath: string, value: unknown): Promise<void>;
  writeManifest(): Promise<void>;
}

function serialized(value: unknown): Buffer {
  return Buffer.from(`${JSON.stringify(value)}\n`);
}

function metadata(value: unknown, locale?: 'zh-CN' | 'en'): GeneratedArtifactMetadata {
  const bytes = serialized(value);
  const schemaVersion =
    value && typeof value === 'object' && 'schemaVersion' in value
      ? Number((value as { schemaVersion: unknown }).schemaVersion)
      : undefined;
  return {
    bytes: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    locale,
    ...(Number.isSafeInteger(schemaVersion) ? { schemaVersion } : {})
  };
}

function stageFixture(waveModel: EndgameWaveModel) {
  return {
    id: 'fixture',
    configId: 1,
    variant: 'floor' as const,
    battles: [
      {
        slot: 1,
        stages: [
          {
            eventId: 1,
            stageId: 1,
            level: 50,
            hardLevelGroup: 1,
            stageAbilities: [],
            previewMonsterIds: [],
            waveModel
          }
        ]
      }
    ]
  };
}

const fixedWave = { kind: 'fixed', waves: [{ wave: 1, enemies: [] }] } satisfies EndgameWaveModel;
const spawnWave = {
  kind: 'spawn-sequence',
  waveGroupId: 1,
  waves: [{ waveId: 1, monsterGroups: [{ monsterGroupId: 2, orderedEnemies: [] }], params: [] }]
} satisfies EndgameWaveModel;

async function createFixture(): Promise<Fixture> {
  const root = await mkdtemp(path.join(process.cwd(), '.build-input-validation-'));
  temporaryRoots.push(root);
  const sourceRoot = path.join(root, 'source');
  const generatedRoot = path.join(root, 'generated');
  const staticGeneratedRoot = path.join(root, 'static-generated');
  await Promise.all([
    mkdir(path.join(sourceRoot, 'TextMap'), { recursive: true }),
    mkdir(generatedRoot, { recursive: true }),
    mkdir(staticGeneratedRoot, { recursive: true })
  ]);
  const textMaps = {
    'zh-CN': { code: 'CHS', value: { '1': '测试' } },
    en: { code: 'EN', value: { '1': 'Test' } }
  } as const;
  await Promise.all(
    Object.values(textMaps).map(({ code, value }) =>
      writeFile(path.join(sourceRoot, 'TextMap', `TextMap${code}.json`), JSON.stringify(value))
    )
  );

  const routes = {
    characters: ['1'],
    'light-cones': ['2'],
    relics: ['3'],
    enemies: ['4']
  };
  const datasets: EndgameDatasetByMode = {
    moc: {
      schemaVersion: ENDGAME_SCHEMA_VERSION,
      mode: 'moc',
      groups: [{ mode: 'moc', groupId: 10, encounters: [stageFixture(fixedWave)] }]
    },
    pf: {
      schemaVersion: ENDGAME_SCHEMA_VERSION,
      mode: 'pf',
      groups: [
        { mode: 'pf', groupId: 20, encounters: [stageFixture(spawnWave)], battleWillMechanics: [] }
      ]
    },
    as: {
      schemaVersion: ENDGAME_SCHEMA_VERSION,
      mode: 'as',
      groups: [
        {
          mode: 'as',
          groupId: 30,
          encounters: [{ ...stageFixture(fixedWave), bossGuides: [] }],
          axiomSets: []
        }
      ]
    },
    aa: {
      schemaVersion: ENDGAME_SCHEMA_VERSION,
      mode: 'aa',
      groups: [
        {
          mode: 'aa',
          groupId: 40,
          encounters: [{ ...stageFixture(spawnWave), variant: 'boss-hard', traits: [] }]
        }
      ]
    }
  };
  const artifacts: DataManifest['artifacts'] = {};

  const fileFor = (logicalPath: string) =>
    logicalPath.startsWith('static/generated/')
      ? path.join(staticGeneratedRoot, logicalPath.slice('static/generated/'.length))
      : path.join(generatedRoot, logicalPath);
  const writeArtifact = async (logicalPath: string, value: unknown, locale?: 'zh-CN' | 'en') => {
    const file = fileFor(logicalPath);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, serialized(value));
    artifacts[logicalPath] = metadata(value, locale);
  };

  const v2Source = {
    AvatarConfig: [{ AvatarID: 1, DamageType: 'Fire' }],
    AvatarConfigLD: [],
    AvatarRelicRecommendLD: [],
    AvatarRelicRecommend: [
      {
        AvatarID: 1,
        Set4IDList: [3],
        Set2IDList: [3],
        PropertyList3: ['HPAddedRatio'],
        PropertyList4: ['SpeedDelta'],
        PropertyList5: ['FireAddedRatio'],
        PropertyList6: ['SPRatioBase'],
        SubAffixPropertyList: ['HPAddedRatio']
      }
    ],
    RelicMainAffixAvatarValue: [
      {
        AvatarID: 1,
        ...Object.fromEntries(
          WEIGHT_CATEGORIES.filter((key) => key !== 'StatusResistance').map((key) => [key, 1])
        )
      }
    ],
    RelicSubAffixAvatarValue: [
      {
        AvatarID: 1,
        ...Object.fromEntries(
          WEIGHT_CATEGORIES.filter(
            (key) => !['DamageAddedRatio', 'SPRatio', 'HealRatio'].includes(key)
          ).map((key) => [key, 1])
        )
      }
    ],
    RelicMainAffixBaseValue: Object.entries(STAT_CATEGORY)
      .filter(([, category]) => category !== 'StatusResistance')
      .map(([key, category]) => ({
        RelicMainAffix: key,
        Type: category,
        BaseValue: 1,
        ValuePerLevel: 1
      })),
    RelicSubAffixBaseValue: Object.entries(STAT_CATEGORY)
      .filter(([key]) => relicStatSemantics(key as RelicStatKey).canBeSubstat)
      .map(([key, category]) => ({ RelicSubAffix: key, Type: category, BaseValue: 1 }))
  };
  await mkdir(path.join(sourceRoot, 'ExcelOutput'), { recursive: true });
  await Promise.all(
    Object.entries(v2Source).map(([name, rows]) =>
      writeFile(path.join(sourceRoot, 'ExcelOutput', `${name}.json`), JSON.stringify(rows))
    )
  );
  const signatureFile = path.join(root, 'signature.json');
  await writeFile(signatureFile, JSON.stringify({ schemaVersion: 1, standard: {}, limited: {} }));
  const ratingV2PolicyFile = path.join(root, 'profile-overrides.json');
  await writeFile(
    ratingV2PolicyFile,
    JSON.stringify({
      schemaVersion: 2,
      sourceCommit: commit,
      sourceDigests: await ratingV2SourceDigests(sourceRoot),
      basis: 'Synthetic fixture',
      mainWeights: [],
      agnosticSlots: []
    })
  );
  await writeArtifact(
    'runtime/relic-rating-v2.json',
    await buildRatingV2Profiles(
      sourceRoot,
      await loadRatingV2Tables(sourceRoot),
      commit,
      ratingV2PolicyFile
    )
  );

  const enemyIdentities = [
    { monsterId: '4', name: 'Enemy' },
    { monsterId: '41', name: 'Enemy variant' }
  ];
  const enemySearchEntry = { id: '4', name: 'Enemy', variants: enemyIdentities };

  for (const locale of ['zh-CN', 'en'] as const) {
    const camp = { id: '99', sortId: 99, name: locale === 'en' ? 'Fixture camp' : '测试阵营' };
    for (const [category, id] of [
      ['characters', '1'],
      ['light-cones', '2'],
      ['relics', '3']
    ] as const) {
      await writeArtifact(`views/${locale}/catalogs/${category}.json`, [{ id }], locale);
      await writeArtifact(
        `views/${locale}/details/${category}/${id}.json`,
        { id, stable: 1 },
        locale
      );
    }
    await writeArtifact(
      `views/${locale}/catalogs/enemies.json`,
      [
        {
          ...enemySearchEntry,
          type: 'Minion',
          camp,
          representative: { monsterId: '4', weaknesses: [] }
        }
      ],
      locale
    );
    await writeArtifact(
      `views/${locale}/details/enemies/4.json`,
      {
        template: {
          monsterTemplateId: '4',
          name: 'Enemy',
          rank: 'Minion',
          camp,
          baseStats: { hp: '1', attack: '1', defence: '1', criticalDamage: '1' }
        },
        defaultMonsterId: '4',
        monsters: enemyIdentities.map((identity) => ({
          ...identity,
          statsRef: 0,
          weaknesses: [],
          resistances: [],
          specialResistances: [],
          summons: [],
          skills: [],
          skillPhases: [{ index: 1, skillIds: [] }]
        })),
        statProgressions: [
          {
            minLevel: 1,
            maxLevel: 1,
            defaultLevel: 1,
            hp: ['1'],
            attack: ['1'],
            defence: ['1'],
            speed: ['1'],
            toughness: ['1'],
            effectHit: ['0'],
            effectResistance: ['0']
          }
        ],
        skillDefinitions: []
      },
      locale
    );
    await writeArtifact(
      `views/${locale}/catalogs/game-labels.json`,
      {
        relicSlots: Object.fromEntries(gameLabelRelicSlots.map((key) => [key, key])),
        elements: Object.fromEntries(gameLabelElements.map((key) => [key, key])),
        properties: Object.fromEntries(gameLabelProperties.map((key) => [key, key]))
      },
      locale
    );
    await writeArtifact(
      `views/${locale}/catalogs/relic-properties.json`,
      [{ propertyType: 'HPDelta' }],
      locale
    );
    for (const mode of ['moc', 'pf', 'as', 'aa'] as const)
      await writeArtifact(`views/${locale}/endgame/${mode}.json`, datasets[mode], locale);
    await writeArtifact(
      `views/${locale}/homepage.json`,
      {
        schemaVersion: 2,
        gameVersion: '4.5',
        baseline: {
          version: '4.4',
          repository: 'https://github.com/example/data.git',
          commit: 'b'.repeat(40),
          digest: 'c'.repeat(64)
        },
        additions: { characters: [], 'light-cones': [], relics: [], enemies: [] }
      },
      locale
    );
    await writeArtifact(
      `views/${locale}/search-inputs.json`,
      { catalogs: { enemy: [enemySearchEntry] } },
      locale
    );
    await writeArtifact(
      `static/generated/${locale}/search.json`,
      {
        schemaVersion: 3,
        normalizationVersion: 1,
        namingPolicyVersion: CHARACTER_NAMING_POLICY_VERSION,
        sourceCommit: commit,
        metadataDigest: 'fixture',
        documents: [
          {
            key: 'enemy:4',
            target: { kind: 'enemy', id: '4' },
            canonicalName: 'Enemy',
            officialAliases: ['Enemy variant'],
            playerAliases: []
          }
        ],
        locale,
        endgameTargets: [{ id: '4', name: 'Enemy', occurrences: [] }]
      },
      locale
    );
    await writeArtifact(
      `static/generated/${locale}/player-equipment.json`,
      {
        schemaVersion: 1,
        locale,
        lightCones: [{ id: '2' }],
        relicSets: [{ id: '3' }]
      },
      locale
    );
    await writeArtifact(
      `static/generated/${locale}/player-light-cones/2.json`,
      {
        schemaVersion: 1,
        locale,
        id: '2',
        baseStats: { minLevel: 1, maxLevel: 80, defaultLevel: 80, stages: [] },
        passive: {
          id: '2',
          name: 'Effect',
          superimposition: { scalingParamIndexes: [], levels: [] }
        }
      },
      locale
    );
  }
  await writeArtifact(
    'views/en/endgame-occurrences/4',
    {
      schemaVersion: 4,
      locale: 'en',
      target: { kind: 'endgame', id: '4' },
      periods: [],
      occurrences: {}
    },
    'en'
  );
  await writeArtifact('runtime/character-team-recommendations.json', {
    schemaVersion: 1,
    teamsByAvatar: {},
    groups: {}
  });
  await writeArtifact('runtime/player.json', {
    schemaVersion: 2,
    propertyTypes: Object.keys(PLAYER_PROPERTY_SEMANTICS).sort(),
    avatarPromotions: {},
    lightConePromotions: {},
    lightConeAbilities: {},
    relics: {},
    relicMainAffixes: {},
    relicSubAffixes: {},
    relicSets: {},
    traces: {},
    eidolonSkillLevels: {}
  });
  const playerRuntime = { schemaVersion: 2 };
  const playerRatings = { schemaVersion: 1 };
  const playerRuntimeUrl = `/generated/player/runtime-${metadata(playerRuntime).sha256}.json`;
  const playerRatingsUrl = `/generated/player/ratings-${metadata(playerRatings).sha256}.json`;
  await writeArtifact(`static${playerRuntimeUrl}`, playerRuntime);
  await writeArtifact(`static${playerRatingsUrl}`, playerRatings);
  await writeArtifact('runtime/player-reference-urls.json', {
    schemaVersion: 1,
    runtime: playerRuntimeUrl,
    ratings: playerRatingsUrl
  });
  await writeArtifact('runtime/relic-score-recommendations.json', {
    '1': {
      avatarId: '1',
      cavernSetIds: [],
      planarSetIds: [],
      mainStatOptions: [
        { slot: 'BODY', propertyTypes: [] },
        { slot: 'FOOT', propertyTypes: [] },
        { slot: 'NECK', propertyTypes: [] },
        { slot: 'OBJECT', propertyTypes: [] }
      ],
      subStatPropertyTypes: []
    }
  });

  const materials = ['2', '211', '221'].map((id) => ({
    id,
    mainType: 'Synthetic',
    subType: 'Synthetic',
    rarity: 'Rare',
    iconKey: id
  }));
  const promotions = [{ promotion: 0, maxLevel: 2, cost: {} }];
  await writeArtifact('static/generated/training/shared.json', {
    schemaVersion: 1,
    characterExp: { '1': [10] },
    lightConeExp: { '1': [10] },
    materials,
    characterExpItems: [{ itemId: '211', exp: 10 }],
    lightConeExpItems: [{ itemId: '221', exp: 10, creditCost: 5 }],
    characterExpCreditDivisor: 10
  });
  await writeArtifact('static/generated/training/characters/1.json', {
    schemaVersion: 3,
    avatarId: '1',
    expGroup: '1',
    promotions,
    profiles: [
      {
        avatarId: '1',
        enhancedId: 0,
        nodes: [
          {
            key: '1:0:10',
            pointId: '10',
            pointType: 2,
            kind: 'default',
            defaultUnlock: true,
            maxLevel: 1,
            prerequisiteIds: [],
            linkedSkillIds: [],
            bindings: [],
            steps: [{ level: 1, requiredPromotion: 0, requiredCharacterLevel: 0, cost: {} }]
          }
        ]
      }
    ]
  });
  await writeArtifact('static/generated/training/light-cones/2.json', {
    schemaVersion: 1,
    equipmentId: '2',
    expGroup: '1',
    promotions
  });
  for (const locale of ['zh-CN', 'en'] as const) {
    await writeArtifact(
      `static/generated/${locale}/materials.json`,
      {
        schemaVersion: 1,
        locale,
        materials: materials.map((material) => ({ ...material, name: `synthetic ${material.id}` }))
      },
      locale
    );
    await writeArtifact(
      `static/generated/${locale}/material-details.json`,
      {
        schemaVersion: 1,
        locale,
        materials: materials.map(({ id }) => ({ id }))
      },
      locale
    );
  }

  const localeEntry = (locale: 'zh-CN' | 'en') => {
    const localeArtifacts = Object.values(artifacts).filter((entry) => entry.locale === locale);
    return {
      textMapCode: textMaps[locale].code,
      textMapDigest: canonicalJsonDigest(textMaps[locale].value),
      counts: { characters: 1, lightCones: 1, relics: 1, relicProperties: 1, enemies: 1 },
      endgame: {},
      enemyOccurrences: {},
      search: { documents: 1, endgameTargets: 1, occurrenceReferences: 0, occurrenceShards: 1 },
      localization: {
        total: 0,
        statuses: { available: 0, absent: 0, missing: 0, empty: 0, invalid: 0, unsupported: 0 },
        requirements: { required: 0, optional: 0 },
        visibility: { emitted: 0, hidden: 0 },
        fallbackUse: { used: 0, notUsed: 0 },
        routeReachability: { reachable: 0, unreachable: 0 },
        unclassified: 0,
        invalidProgramStateErrors: 0
      },
      artifacts: {
        files: localeArtifacts.length,
        bytes: localeArtifacts.reduce((sum, entry) => sum + entry.bytes, 0)
      }
    };
  };
  const manifest = {
    schemaVersion: DATA_MANIFEST_SCHEMA_VERSION,
    signatureInput: (await readSignatures(signatureFile)).metadata,
    ratingV2PolicyInput: (await readRatingV2PolicyInput(ratingV2PolicyFile)).metadata,
    ratingV2BenchmarkInput: await readRatingV2BenchmarkInput(),
    playerProbabilityDigest: PLAYER_PROBABILITY_DIGEST,
    sourceCommit: commit,
    sourceVersion,
    gameVersionFull: '4.5.0',
    gameVersion: '4.5',
    generatedLocales: ['zh-CN', 'en'],
    publicLocale: 'zh-CN',
    publicLocales: ['zh-CN', 'en'],
    routePaths: buildGeneratedRouteInventory(routes, datasets).routePaths,
    enhancementComparisonIds: [],
    locales: { 'zh-CN': localeEntry('zh-CN'), en: localeEntry('en') },
    dataRevision: '',
    artifacts,
    counts: { characters: 1, lightCones: 1, relics: 1, relicProperties: 1, enemies: 1 },
    routes,
    endgame: {}
  } as unknown as DataManifest;

  const writeManifest = async () => {
    manifest.dataRevision = computeDataRevision(manifest);
    await writeFile(path.join(generatedRoot, 'manifest.json'), serialized(manifest));
  };
  const rewrite = async (logicalPath: string, value: unknown) => {
    const locale = artifacts[logicalPath].locale;
    await writeFile(fileFor(logicalPath), serialized(value));
    artifacts[logicalPath] = metadata(value, locale);
    for (const currentLocale of ['zh-CN', 'en'] as const) {
      const localeArtifacts = Object.values(artifacts).filter(
        (entry) => entry.locale === currentLocale
      );
      manifest.locales[currentLocale].artifacts = {
        files: localeArtifacts.length,
        bytes: localeArtifacts.reduce((sum, entry) => sum + entry.bytes, 0)
      };
    }
    await writeManifest();
  };
  await writeManifest();

  return {
    sourceRoot,
    generatedRoot,
    staticGeneratedRoot,
    manifest,
    validate: (overrides = {}) =>
      validateBuildInputs({
        signatureFile,
        ratingV2PolicyFile,
        sourceRoot,
        generatedRoot,
        staticGeneratedRoot,
        sourceMetadata: {
          sourceCommit: commit,
          sourceVersion,
          gameVersionFull: '4.5.0',
          gameVersion: '4.5'
        },
        expectedCommit: commit,
        ...overrides
      }),
    rewrite,
    writeManifest
  };
}

describe('production build-input validation', () => {
  it('accepts a complete dual-locale fixture', async () => {
    const fixture = await createFixture();
    await expect(fixture.validate()).resolves.toMatchObject({
      manifest: { sourceCommit: commit },
      artifacts: { files: Object.keys(fixture.manifest.artifacts).length }
    });
  });

  it.each([
    [{ mode: 'moc', groupId: 10 }, /en Endgame moc group=10\.encounters/],
    [
      {
        mode: 'moc',
        groupId: 10,
        encounters: [stageFixture({ ...fixedWave, kind: 'invalid' } as never)]
      },
      /en Endgame moc group=10 encounter=fixture slot=1 stage=1 has invalid waveModel.kind/
    ],
    [
      {
        mode: 'moc',
        groupId: 10,
        encounters: [
          stageFixture({
            kind: 'fixed',
            waves: [
              {
                wave: 1,
                enemies: [
                  {
                    monsterId: 4,
                    hp: {},
                    mechanics: { summons: [4] },
                    summonTargets: [null]
                  } as never
                ]
              }
            ]
          })
        ]
      },
      /moc stage=1 monster=4 summonTargets: invalid target identity/
    ]
  ])('rejects malformed Endgame placements or targets with context', async (group, error) => {
    const fixture = await createFixture();
    await fixture.rewrite('views/en/endgame/moc.json', {
      schemaVersion: ENDGAME_SCHEMA_VERSION,
      mode: 'moc',
      groups: [group]
    });
    await expect(fixture.validate()).rejects.toThrow(error);
  });

  it('rejects stale signature profile bytes and spurious localized links', async () => {
    const stale = await createFixture();
    stale.manifest.signatureInput.sha256 = '0'.repeat(64);
    await stale.writeManifest();
    await expect(stale.validate()).rejects.toThrow('Stale signature profile');
    const extra = await createFixture();
    await extra.rewrite('views/en/details/light-cones/2.json', {
      id: '2',
      signatureCharacter: { id: '1', name: 'Fixture' }
    });
    await expect(extra.validate()).rejects.toThrow('Invalid localized signature');
  });

  it('rejects stale local Rating V2 policy bytes even with intact generated artifacts', async () => {
    const fixture = await createFixture();
    fixture.manifest.ratingV2PolicyInput.sha256 = '0'.repeat(64);
    await fixture.writeManifest();
    await expect(fixture.validate()).rejects.toThrow('Rating V2 policy input mismatch');
  });

  it('rejects availability without a corresponding template shard', async () => {
    const fixture = await createFixture();
    fixture.manifest.locales.en.enemyOccurrences['4'] = ['4'];
    await fixture.writeManifest();
    await expect(fixture.validate()).rejects.toThrow(/inventory|schema/i);
  });

  it('rejects the old generated manifest and occurrence shard schemas', async () => {
    const manifest = await createFixture();
    manifest.manifest.schemaVersion = 47 as never;
    await manifest.writeManifest();
    await expect(manifest.validate()).rejects.toThrow(/schema/i);

    const shard = await createFixture();
    await shard.rewrite('views/en/endgame-occurrences/4', {
      schemaVersion: 2,
      locale: 'en',
      target: { kind: 'endgame', id: '4' },
      periods: [],
      occurrences: {}
    });
    await expect(shard.validate()).rejects.toThrow('shard identity mismatch');
  });

  it('rejects expected commit, prepared source version and TextMap identity drift', async () => {
    const fixture = await createFixture();
    await expect(fixture.validate({ expectedCommit: 'b'.repeat(40) })).rejects.toThrow(
      'HSR_EXPECTED_DATA_COMMIT'
    );
    await expect(
      fixture.validate({
        sourceMetadata: {
          sourceCommit: commit,
          sourceVersion: 'OSPRODWin4.6.0_fixture',
          gameVersionFull: '4.6.0',
          gameVersion: '4.6'
        }
      })
    ).rejects.toThrow('sourceVersion');
    await writeFile(path.join(fixture.sourceRoot, 'TextMap', 'TextMapEN.json'), '{"1":"Changed"}');
    await expect(fixture.validate()).rejects.toThrow('TextMap digest');
  });

  it('rejects missing, unexpected, corrupt and schema-mismatched artifacts', async () => {
    const missing = await createFixture();
    await rm(path.join(missing.generatedRoot, 'views', 'en', 'homepage.json'));
    await expect(missing.validate()).rejects.toThrow();

    const unexpected = await createFixture();
    await writeFile(path.join(unexpected.generatedRoot, 'unexpected.json'), '{}');
    await expect(unexpected.validate()).rejects.toThrow('published JSON tree');

    const corrupt = await createFixture();
    const catalog = path.join(corrupt.generatedRoot, 'views', 'en', 'catalogs', 'characters.json');
    await writeFile(catalog, '{');
    await expect(corrupt.validate()).rejects.toThrow();

    const schema = await createFixture();
    schema.manifest.artifacts['views/en/homepage.json'].schemaVersion = 9;
    await schema.writeManifest();
    await expect(schema.validate()).rejects.toThrow('schema mismatch');
  });

  it('rejects stale dataRevision and locale artifact summaries', async () => {
    const revision = await createFixture();
    revision.manifest.dataRevision = '0'.repeat(64);
    await writeFile(
      path.join(revision.generatedRoot, 'manifest.json'),
      serialized(revision.manifest)
    );
    await expect(revision.validate()).rejects.toThrow('revision');

    const summary = await createFixture();
    summary.manifest.locales.en.artifacts.bytes += 1;
    await summary.writeManifest();
    await expect(summary.validate()).rejects.toThrow('artifact summary');
  });

  it('rejects catalog/detail route closure and English shard identity drift', async () => {
    const catalog = await createFixture();
    await catalog.rewrite('views/en/catalogs/characters.json', [{ id: '9' }]);
    await expect(catalog.validate()).rejects.toThrow('catalog does not match manifest routes');

    const shard = await createFixture();
    await shard.rewrite('views/en/endgame-occurrences/4', {
      schemaVersion: 4,
      locale: 'en',
      target: { kind: 'endgame', id: '5' },
      periods: [],
      occurrences: {}
    });
    await expect(shard.validate()).rejects.toThrow('shard identity mismatch');
  });

  it('rejects stale Enemy search identities even with matching artifact hashes', async () => {
    const fixture = await createFixture();
    await fixture.rewrite('views/en/search-inputs.json', {
      catalogs: {
        enemy: [{ id: '4', name: 'Enemy', variants: [{ monsterId: '999', name: 'Enemy' }] }]
      }
    });
    await expect(fixture.validate()).rejects.toThrow('Enemy search inventory differs from catalog');
  });

  it('rejects invalid or inconsistent Enemy camps even with refreshed artifact hashes', async () => {
    const fixture = await createFixture();
    const catalogFile = 'views/en/catalogs/enemies.json';
    const detailFile = 'views/en/details/enemies/4.json';
    const catalog = JSON.parse(
      await readFile(path.join(fixture.generatedRoot, catalogFile), 'utf8')
    );
    const detail = JSON.parse(await readFile(path.join(fixture.generatedRoot, detailFile), 'utf8'));
    catalog[0].camp.id = '1';
    await fixture.rewrite(catalogFile, catalog);
    await expect(fixture.validate()).rejects.toThrow('Enemy catalog 4 does not match');
    detail.template.camp.sortId = '99';
    await fixture.rewrite(detailFile, detail);
    await expect(fixture.validate()).rejects.toThrow(
      'Enemy 4 has an invalid template or detail shape'
    );
  });

  it('accepts schema-valid semantic detail drift after integrity metadata is refreshed', async () => {
    const fixture = await createFixture();
    await fixture.rewrite('views/en/details/characters/1.json', {
      id: '1',
      baseStats: { stages: [{ fromLevel: 1, toLevel: 20, hp: { base: 999, perLevel: 1 } }] }
    });
    await expect(fixture.validate()).resolves.toBeDefined();

    const structuralProjection = (base: number) => ({
      catalogs: { characters: [], 'light-cones': [], relics: [], enemies: [] },
      details: {
        characters: [
          {
            id: '1',
            baseStats: { stages: [{ fromLevel: 1, toLevel: 20, hp: { base, perLevel: 1 } }] }
          }
        ],
        'light-cones': [],
        relics: [],
        enemies: []
      },
      relicProperties: [],
      endgame: { datasets: { moc: {}, pf: {}, as: {}, aa: {} } },
      globalSearchIndex: { documents: [], endgameTargets: [] },
      homepage: {},
      occurrenceShards: {}
    });
    expect(() =>
      assertCrossLocaleStructuralParity(structuralProjection(100), structuralProjection(999))
    ).toThrow('Cross-locale structural mismatch');
  });
});
import { PLAYER_PROBABILITY_DIGEST } from '../../scripts/data/player-reference.js';
