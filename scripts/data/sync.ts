import { readSignatures, validateSignatures } from './signatures.js';
import { playerAliasesPath, syncPlayerAliasSkeleton } from './player-aliases.js';
import { serializeCharacterNames } from './search-names.js';
import { enhancementComparisonArtifact } from '../../src/lib/domain/enhancement-comparison.js';
import { buildEnhancementComparisons } from './domain/enhancement-comparison.js';
import {
  comparisonSkillRows,
  projectEnhancementComparison
} from './projection/enhancement-comparison.js';
import { createHash } from 'node:crypto';
import {
  buildPlayerReferences,
  PLAYER_PROBABILITY_DIGEST,
  PLAYER_REFERENCE_URLS_ARTIFACT
} from './player-reference.js';
import { access, copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  CatalogEntry,
  Character,
  DataManifest,
  GeneratedArtifactMetadata,
  RelicCatalogEntry,
  RelicProperty
} from '../../src/lib/domain/types.js';
import { parseTextHash } from '../../src/lib/domain/types.js';
import { DATA_MANIFEST_SCHEMA_VERSION } from '../../src/lib/domain/data-manifest.js';
import { TEAM_RECOMMENDATIONS_ARTIFACT } from '../../src/lib/domain/team-recommendation.js';
import { buildCharacterTeamRecommendations } from './team-recommendations.js';
import {
  catalogTrailblazerText,
  projectWithTrailblazerText
} from './projection/trailblazer-text.js';
import {
  createTextResolver,
  loadTextMap,
  runtimeTextSourceFromRef,
  localizationHealthTotals,
  type TextDiagnosticDisposition,
  type BuildTextProvenance
} from './localization.js';
import { addDescriptionDiagnostics, createDescriptionDiagnosticSummary } from './levelled.js';
import { createMissingTextAuditCollector } from './missing-text.js';
import {
  assertDataRoot,
  assertInsideSite,
  auditRoot,
  generatedRoot,
  siteRoot,
  staticGeneratedRoot
} from './paths.js';
import { mergeConfigSources, readTable } from './raw.js';
import { classifyAvatarSkill } from './skills.js';
import { normalizeSpecialEffectLinks } from './special-effects.js';
import {
  createAvatarSpecialSkillTreeAudit,
  normalizeAvatarSpecialSkillRelations,
  resolveAvatarSpecialSkillRelations
} from './avatar-special-skills.js';
import { characterLdSourceNames, characterLdSourceSpecs } from './character-sources.js';
import { DATA_GENERATION_TABLE_NAMES } from './source-requirements.js';
import {
  buildRatingV2Profiles,
  readRatingV2PolicyInput,
  readRatingV2BenchmarkInput
} from './relic-rating-v2.js';
import { gameTextToPlain, normalizeGameText } from '../../src/lib/domain/game-text.js';
import { buildPlayerEquipmentCatalog } from '../../src/lib/player/equipment.js';
import { collectEndgameSearchTargets } from '../../src/lib/domain/search-index.js';
import { deriveCharacterNames } from './character-names.js';
import {
  buildSearchDocuments,
  loadPlayerAliases,
  type SearchBuildInputs
} from './search-documents.js';
import { buildEndgameDomain } from './endgame.js';
import { projectEndgame } from './projection/endgame.js';
import {
  buildHomepageVersionData,
  loadHomepageBaseline,
  extractHomepageIds,
  sortedIds,
  homepageCategories,
  assertHomepageVersionData
} from './homepage.js';
import { canonicalJsonDigest, readPreparedSourceMetadata } from './source-metadata.js';
import { buildCharacterDomain } from './domain/character.js';
import { readTrainingSourceTable } from './training-sources.js';
import { buildTrainingDomain, auditTrainingDomain } from './domain/training.js';
import { projectMaterials, projectMaterialDetails } from './projection/material.js';
import {
  validateTrainingBundle,
  validateMaterialDetails
} from '../../src/lib/domain/training/validation.js';
import { buildLightConeDomain } from './domain/light-cone.js';
import { buildRelicDomain } from './domain/relic.js';
import { buildPlayerRuntimeData } from './player-runtime.js';
import { isKnownSkillEffect } from './skill-combat.js';
import type { CharacterSkillTagDiagnostic } from './projection/character-skill-tag.js';
import { projectCharacter } from './projection/character.js';
import { projectLightCone, projectPlayerLightConeDetails } from './projection/light-cone.js';
import { assertGameLabels, projectGameLabels } from './projection/game-labels.js';
import { projectRelic } from './projection/relic.js';
import { buildEnemyDomain } from './domain/enemy.js';
import { textSource } from './domain/shared.js';
import { buildEnemySkillDetails } from './enemy-skill-details.js';
import { summarizeEnemySkillEnergy } from './enemy-skill-energy-audit.js';
import type { EnemySkillEnergyAudit } from './enemy-skill-energy.js';
import { projectEnemies } from './projection/enemy.js';
import { validateSiteMessageFiles } from '../messages.js';
import {
  getGeneratedLocales,
  getPublicLocale,
  getPublicLocales,
  type LocaleConfig
} from './locale-registry.js';
import { getLocaleProjectionPolicy } from './projection/policy.js';
import { assertEnemyOccurrenceParity } from './validation/enemy-occurrences.js';
import { buildEnemyOccurrenceShards } from './enemy-occurrences.js';
import { buildEndgameOccurrenceShards } from './endgame-occurrence-shards.js';
import { assertCrossLocaleStructuralParity } from './structural-parity.js';
import { assertEnglishCjkReport, auditEnglishCjk } from './english-cjk.js';
import { buildGeneratedRouteInventory } from './routes.js';
import { computeDataRevision } from './generated-artifacts.js';
import {
  assertValidationReport,
  mergeValidationReports,
  validateLocalizationHealth,
  validateProductProjection,
  validateRelationAudits
} from './robustness-invariants.js';

type Raw = Record<string, any>;

const by = <T extends Raw>(rows: T[], key: string): Map<string, T> =>
  new Map(rows.map((row) => [String(row[key]), row]));

const grouped = <T extends Raw>(rows: T[], key: string): Map<string, T[]> => {
  const result = new Map<string, T[]>();
  for (const row of rows) {
    const id = String(row[key]);
    result.set(id, [...(result.get(id) ?? []), row]);
  }
  return result;
};

async function resetDirectory(directory: string): Promise<void> {
  assertInsideSite(directory);
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
}

async function pathExists(target: string): Promise<boolean> {
  return access(target).then(
    () => true,
    () => false
  );
}

interface DirectoryPublication {
  target: string;
  next: string;
  previous: string;
}

export async function publishGeneratedDirectories(
  publications: DirectoryPublication[]
): Promise<void> {
  for (const publication of publications) {
    assertInsideSite(publication.target);
    assertInsideSite(publication.next);
    assertInsideSite(publication.previous);
  }
  for (const publication of publications) {
    await rm(publication.previous, { recursive: true, force: true });
  }
  const backedUp: DirectoryPublication[] = [];
  const published: DirectoryPublication[] = [];
  try {
    for (const publication of publications) {
      if (await pathExists(publication.target)) {
        await rename(publication.target, publication.previous);
        backedUp.push(publication);
      }
      await rename(publication.next, publication.target);
      published.push(publication);
    }
  } catch (error) {
    for (const publication of [...publications].reverse()) {
      if (published.includes(publication) && (await pathExists(publication.target)))
        await rm(publication.target, { recursive: true, force: true });
      if (backedUp.includes(publication) && (await pathExists(publication.previous)))
        await rename(publication.previous, publication.target);
    }
    throw error;
  }
  for (const publication of publications)
    await rm(publication.previous, { recursive: true, force: true });
}

export async function publishGeneratedTrees(
  nextGeneratedRoot: string,
  nextStaticGeneratedRoot: string
): Promise<void> {
  await publishGeneratedDirectories([
    { target: generatedRoot, next: nextGeneratedRoot, previous: `${generatedRoot}.previous` },
    {
      target: staticGeneratedRoot,
      next: nextStaticGeneratedRoot,
      previous: `${staticGeneratedRoot}.previous`
    }
  ]);
}

async function verifyGeneratedArtifacts(
  artifacts: Record<string, GeneratedArtifactMetadata>,
  nextGeneratedRoot: string,
  nextStaticGeneratedRoot: string
): Promise<void> {
  for (const [logicalPath, metadata] of Object.entries(artifacts)) {
    const file = logicalPath.startsWith('static/generated/')
      ? path.join(nextStaticGeneratedRoot, logicalPath.slice('static/generated/'.length))
      : path.join(nextGeneratedRoot, logicalPath);
    const serialized = await readFile(file);
    if (
      serialized.byteLength !== metadata.bytes ||
      createHash('sha256').update(serialized).digest('hex') !== metadata.sha256
    )
      throw new Error(`Generated artifact failed pre-publication validation: ${logicalPath}`);
    JSON.parse(serialized.toString('utf8'));
  }
}

async function writeJson(file: string, value: unknown): Promise<void> {
  assertInsideSite(file);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(value)}\n`, 'utf8');
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

export async function syncData(candidate?: string, dataRoot?: string): Promise<DataManifest> {
  const root = assertDataRoot(dataRoot);
  const locale = getPublicLocale();
  const generatedLocales = getGeneratedLocales();
  const sourceMetadata = await readPreparedSourceMetadata(root, candidate);
  const homepageBaseline = await loadHomepageBaseline(sourceMetadata.sourceCommit, candidate);
  const commit = sourceMetadata.sourceCommit;
  const sourceVersion = sourceMetadata.sourceVersion;
  const gameVersion = {
    gameVersionFull: sourceMetadata.gameVersionFull,
    gameVersion: sourceMetadata.gameVersion
  };
  const siteMessageCatalogs = await validateSiteMessageFiles();

  console.log(`读取上游数据：${root}`);
  console.log(`上游版本：${commit.slice(0, 12)} · ${sourceVersion}`);
  if (sourceMetadata.versionCommit)
    console.log(`有效游戏版本：${gameVersion.gameVersionFull} · ${sourceMetadata.versionCommit}`);

  const localeRuntimes = await Promise.all(
    generatedLocales.map(async (config) => {
      const missingText = createMissingTextAuditCollector();
      const textMap = await loadTextMap(root, config.textMapCode);
      const textMapDigest = canonicalJsonDigest(textMap);
      const text = await createTextResolver(
        { locale: config.locale, textMapCode: config.textMapCode },
        textMap,
        (kind, identifier, textSource) => {
          missingText.record(
            kind === 'invalid-reference' ? 'D' : 'A',
            kind === 'invalid-reference'
              ? 'invalid-reference'
              : `missing-${config.locale.toLowerCase()}-text`,
            textSource,
            identifier
          );
        }
      );
      return {
        config,
        textMap,
        textMapDigest,
        text,
        missingText,
        descriptionDiagnostics: createDescriptionDiagnosticSummary()
      };
    })
  );
  const baseRuntime = localeRuntimes.find(({ config }) => config.locale === locale.locale)!;
  const { text, missingText } = baseRuntime;
  const unknownSkillEffects = new Set<string>();
  const source = (entity: string, id: string | number, field: string): BuildTextProvenance => ({
    entity,
    id: String(id),
    field
  });
  const collectDescriptionDiagnostics = (
    runtime: (typeof localeRuntimes)[number],
    entity: string,
    id: string,
    diagnostics: Parameters<typeof addDescriptionDiagnostics>[3]
  ): void => {
    addDescriptionDiagnostics(runtime.descriptionDiagnostics, entity, id, diagnostics);
    for (const diagnostic of diagnostics)
      runtime.missingText.record(
        diagnostic.code === 'invalid-param' ? 'D' : 'B',
        diagnostic.code === 'invalid-param'
          ? 'invalid-description-parameter'
          : 'unsupported-description-parameter',
        source(entity, id, `Level.${diagnostic.level}`),
        diagnostic.placeholder
      );
  };
  const regressionDisposition: TextDiagnosticDisposition = {
    requirement: 'required',
    visibility: 'hidden',
    fallbackUsed: false,
    productRouteReachability: 'unreachable'
  };
  const symbolicResult = text.resolve(
    {
      kind: 'direct',
      ref: { kind: 'symbolic', key: 'RelicDesc_1012' },
      provenance: source('relic-set', '101', 'RelicSetSkillConfig.SkillDesc')
    },
    { diagnosticDisposition: regressionDisposition }
  );
  const hashResult = text.resolve(
    {
      kind: 'direct',
      ref: { kind: 'hash', hash: parseTextHash('12720770977431568614')! },
      provenance: source('regression', 'RelicDesc_1012', 'expectedHash')
    },
    { diagnosticDisposition: regressionDisposition }
  );
  if (
    symbolicResult.status !== 'available' ||
    hashResult.status !== 'available' ||
    symbolicResult.value !== hashResult.value
  ) {
    throw new Error('XXHash64 文本键校验失败：RelicDesc_1012');
  }

  const tableNames = DATA_GENERATION_TABLE_NAMES;
  const loaded = await Promise.all(
    tableNames.map((name) => readTrainingSourceTable<Raw>(root, name))
  );
  const regularTables = Object.fromEntries(
    tableNames.map((name, index) => [name, loaded[index]])
  ) as Record<(typeof tableNames)[number], Raw[]>;
  const ldTableNames = characterLdSourceNames;
  const ldLoaded = await Promise.all(ldTableNames.map((name) => readTable<Raw>(root, name)));
  const ldTables = Object.fromEntries(
    ldTableNames.map((name, index) => [name, ldLoaded[index]])
  ) as Record<(typeof ldTableNames)[number], Raw[]>;
  const tables = { ...regularTables };
  for (const spec of characterLdSourceSpecs)
    tables[spec.tableName] = mergeConfigSources(
      spec.tableName,
      [
        { name: `${spec.tableName}.json`, rows: regularTables[spec.tableName] },
        { name: `${spec.additionalName}.json`, rows: ldTables[spec.additionalName] }
      ],
      spec.identityOf
    );
  const playerRuntimeData = buildPlayerRuntimeData(tables);

  const avatarProperties = by(tables.AvatarPropertyConfig, 'PropertyType');
  const isEmptyTextSource = (value: unknown): boolean =>
    value === undefined ||
    value === null ||
    value === '' ||
    (typeof value === 'object' && Object.keys(value).length === 0);
  const auditResolvedText = (
    runtime: (typeof localeRuntimes)[number],
    value: string,
    textSource: BuildTextProvenance
  ): void => {
    if (/<icon\b/i.test(value))
      runtime.missingText.record('B', 'unsupported-icon-markup', textSource, '<icon>');
  };
  const tr = (
    runtime: (typeof localeRuntimes)[number],
    value: unknown,
    textSource: BuildTextProvenance,
    fallback = '',
    disposition: TextDiagnosticDisposition = {
      requirement: fallback ? 'required' : 'optional',
      visibility: fallback ? 'emitted' : 'hidden',
      fallbackUsed: !!fallback,
      productRouteReachability: 'reachable'
    }
  ): string => {
    if (isEmptyTextSource(value))
      runtime.missingText.record('A', 'missing-source-field', textSource);
    const runtimeSource = runtimeTextSourceFromRef(value, textSource);
    if (!runtimeSource) runtime.text.recordAbsent(textSource, disposition);
    const result = runtimeSource
      ? runtime.text.resolve(runtimeSource, { diagnosticDisposition: disposition })
      : { status: 'absent' as const };
    const resolved = result.status === 'available' ? result.value : '';
    auditResolvedText(runtime, resolved, textSource);
    return normalizeGameText(resolved || fallback);
  };
  // These are complete raw indexes. HideInUI is a standard-presentation rule and must
  // never be applied while building either lookup.
  const avatarSkillById = grouped(tables.AvatarSkillConfig, 'SkillID');
  const avatarConfigsById = by(tables.AvatarConfig, 'AvatarID');
  const avatarGlobalBuffs = grouped(tables.AvatarGlobalBuffConfig, 'AvatarID');
  const avatarTraces = grouped(tables.AvatarSkillTreeConfig, 'AvatarID');
  const avatarRanks = by(tables.AvatarRankConfig, 'RankID');
  const equipmentSkills = grouped(tables.EquipmentSkillConfig, 'SkillID');
  const relicSetRows = by(tables.RelicSetConfig, 'SetID');
  const relicBaseTypes = by(
    tables.RelicBaseType.filter((row) => row.Type),
    'Type'
  );
  const monsterSkillRows = by(tables.MonsterSkillConfig, 'SkillID');
  const avatarSpecialSkillTreeAudit = createAvatarSpecialSkillTreeAudit();
  resolveAvatarSpecialSkillRelations(
    normalizeAvatarSpecialSkillRelations(
      tables.AvatarSpecialSkillTree,
      avatarSpecialSkillTreeAudit
    ),
    {
      avatarConfigsById,
      avatarSkillIds: new Set(avatarSkillById.keys()),
      traceRowsByAvatarId: avatarTraces
    },
    avatarSpecialSkillTreeAudit
  );
  const specialEffectLinks = normalizeSpecialEffectLinks(
    tables.AvatarSkillLink,
    tables.AvatarServantSkillLink
  );

  const enhancedAvatars = by(tables.AvatarConfigEnhanced, 'AvatarID');

  if (enhancedAvatars.size !== tables.AvatarConfigEnhanced.length)
    throw new Error('AvatarConfigEnhanced 存在重复 AvatarID');

  const enhancedTraceExists = (avatarId: unknown, pointId: unknown): boolean => {
    const config = enhancedAvatars.get(String(avatarId));
    return (
      !!config &&
      (avatarTraces.get(String(avatarId)) ?? []).some(
        (row) =>
          String(row.PointID) === String(pointId) &&
          Number(row.EnhancedID ?? 0) === Number(config.EnhancedID)
      )
    );
  };

  for (const config of tables.AvatarConfigEnhanced) {
    const avatarId = String(config.AvatarID);
    if (!tables.AvatarConfig.some((avatar) => String(avatar.AvatarID) === avatarId))
      throw new Error(`加强配置引用了未知角色：${avatarId}`);
    for (const skillId of config.SkillList ?? [])
      if (!avatarSkillById.has(String(skillId)))
        throw new Error(`角色 ${avatarId} 的加强技能不存在：${skillId}`);
    for (const rankId of config.RankIDList ?? [])
      if (!avatarRanks.has(String(rankId)))
        throw new Error(`角色 ${avatarId} 的加强星魂不存在：${rankId}`);
    if (
      !(avatarTraces.get(avatarId) ?? []).some(
        (row) => Number(row.EnhancedID) === Number(config.EnhancedID)
      )
    )
      throw new Error(`角色 ${avatarId} 缺少 EnhancedID=${config.EnhancedID} 的加强行迹`);
  }

  for (const declaration of tables.AvatarEnhancedSkill) {
    const config = enhancedAvatars.get(String(declaration.AvatarID));
    if (
      !config ||
      !(config.SkillList ?? []).map(String).includes(String(declaration.SkillID)) ||
      !avatarSkillById.has(String(declaration.SkillID)) ||
      !enhancedTraceExists(declaration.AvatarID, declaration.SkillTreeID)
    )
      throw new Error(`无效的加强技能声明：${declaration.AvatarID}:${declaration.SkillID}`);
  }
  for (const declaration of tables.AvatarEnhancedSkillTree)
    if (!enhancedTraceExists(declaration.AvatarID, declaration.SkillTreeID))
      throw new Error(`无效的加强行迹声明：${declaration.AvatarID}:${declaration.SkillTreeID}`);
  for (const declaration of tables.AvatarEnhancedRank) {
    const config = enhancedAvatars.get(String(declaration.AvatarID));
    if (
      !config ||
      !(config.RankIDList ?? []).map(String).includes(String(declaration.RankID)) ||
      !avatarRanks.has(String(declaration.RankID))
    )
      throw new Error(`无效的加强星魂声明：${declaration.AvatarID}:${declaration.RankID}`);
  }

  type CharacterProfileMode = 'base' | 'enhanced';
  const globalBuffProfileKey = (avatarId: string, mode: CharacterProfileMode): string =>
    `${avatarId}:${mode}`;
  const globalBuffRowsByProfile = new Map<string, Raw[]>();
  for (const [avatarId, globalBuffRows] of avatarGlobalBuffs) {
    const avatar = tables.AvatarConfig.find((row) => String(row.AvatarID) === avatarId);
    if (!avatar) throw new Error(`AvatarGlobalBuffConfig 引用了未知角色：${avatarId}`);
    const profileConfigs: Array<{ mode: CharacterProfileMode; config: Raw }> = [
      { mode: 'base', config: avatar }
    ];
    const enhanced = enhancedAvatars.get(avatarId);
    if (enhanced) profileConfigs.push({ mode: 'enhanced', config: enhanced });
    for (const globalBuff of globalBuffRows) {
      const skillId = String(globalBuff.SkillID);
      const skillCategory = classifyAvatarSkill(avatarSkillById.get(skillId)?.[0] ?? {});
      const matches = profileConfigs.filter(
        ({ config }) =>
          (config.SkillList ?? []).map(String).includes(skillId) && skillCategory === 'talent'
      );
      if (matches.length !== 1)
        throw new Error(
          `角色 ${avatarId} 的 AvatarGlobalBuffConfig.SkillID=${skillId} 应唯一关联一个 Talent，实际 ${matches.length} 个`
        );
      const key = globalBuffProfileKey(avatarId, matches[0].mode);
      globalBuffRowsByProfile.set(key, [...(globalBuffRowsByProfile.get(key) ?? []), globalBuff]);
    }
  }

  const missingRelation = (
    entity: string,
    id: string | number,
    field: string,
    targetType: string,
    targetId: unknown,
    exists: boolean
  ): void => {
    if (!exists)
      missingText.record(
        'C',
        'unresolved-relation',
        source(entity, id, field),
        `${targetType}:${String(targetId)}`
      );
  };
  for (const avatar of tables.AvatarConfig) {
    for (const skillId of avatar.SkillList ?? [])
      missingRelation(
        'character',
        avatar.AvatarID,
        'SkillList',
        'character-skill',
        skillId,
        avatarSkillById.has(String(skillId))
      );
    for (const rankId of avatar.RankIDList ?? [])
      missingRelation(
        'character',
        avatar.AvatarID,
        'RankIDList',
        'character-eidolon',
        rankId,
        avatarRanks.has(String(rankId))
      );
  }
  for (const equipment of tables.EquipmentConfig)
    missingRelation(
      'light-cone',
      equipment.EquipmentID,
      'SkillID',
      'light-cone-superimposition',
      equipment.SkillID,
      equipmentSkills.has(String(equipment.SkillID))
    );
  for (const piece of tables.RelicDataInfo)
    missingRelation(
      'relic-piece',
      piece.ID ?? `${piece.SetID}:${piece.Type}`,
      'SetID',
      'relic-set',
      piece.SetID,
      relicSetRows.has(String(piece.SetID))
    );
  for (const config of tables.MonsterConfig)
    for (const skillId of config.SkillList ?? [])
      missingRelation(
        'enemy',
        config.MonsterID,
        'SkillList',
        'enemy-skill',
        skillId,
        monsterSkillRows.has(String(skillId))
      );
  const relicSlots = ['HEAD', 'HAND', 'BODY', 'FOOT', 'NECK', 'OBJECT'] as const;
  const mainAffixPropertyTypes = new Set(
    tables.RelicMainAffixConfig.map((row) => String(row.Property ?? '')).filter(Boolean)
  );
  const subAffixPropertyTypes = new Set(
    tables.RelicSubAffixConfig.map((row) => String(row.Property ?? '')).filter(Boolean)
  );
  const relicPropertyTypes = unique([...mainAffixPropertyTypes, ...subAffixPropertyTypes]).sort(
    (a, b) => a.localeCompare(b)
  );
  const relicPropertyDefinitions = relicPropertyTypes.map((propertyType) => {
    const property = avatarProperties.get(propertyType);
    if (!property) throw new Error(`遗器属性 ${propertyType} 无法关联 AvatarPropertyConfig`);
    const allowedMainSlots = relicSlots.filter((slot) =>
      (relicBaseTypes.get(slot)?.ValidPropertyList ?? []).map(String).includes(propertyType)
    );
    if (mainAffixPropertyTypes.has(propertyType) && !allowedMainSlots.length)
      throw new Error(`遗器主属性 ${propertyType} 没有合法槽位`);
    const iconName = path.posix.basename(String(property.IconPath ?? '').replaceAll('\\', '/'));
    const iconKey = /^[A-Za-z0-9_-]+\.png$/i.test(iconName)
      ? iconName.replace(/\.png$/i, '')
      : undefined;
    return {
      propertyType,
      nameSource: property.PropertyNameRelic ?? property.PropertyName,
      ...(iconKey ? { iconKey } : {}),
      allowedMainSlots,
      canBeSubStat: subAffixPropertyTypes.has(propertyType)
    };
  });

  const allTables = tables as Record<string, Raw[]>;
  const tableSubset = (names: readonly string[]): Record<string, Raw[]> =>
    Object.fromEntries(names.map((name) => [name, allTables[name] ?? []]));
  const signatures = await readSignatures(
    candidate ? path.join(candidate, 'signatures.json') : undefined
  );
  const lightConeDomains = buildLightConeDomain({
    signatures: signatures.index,
    tables: tableSubset([
      'EquipmentConfig',
      'EquipmentSkillConfig',
      'EquipmentPromotionConfig',
      'ItemConfigEquipment',
      'AvatarBaseType',
      'AvatarPropertyConfig'
    ])
  });
  const relicDomains = buildRelicDomain({
    tables: tableSubset([
      'RelicSetConfig',
      'RelicSetSkillConfig',
      'RelicDataInfo',
      'RelicBaseType',
      'RelicMainAffixConfig',
      'RelicSubAffixConfig',
      'ItemComefrom'
    ])
  });
  const characterDomainSource = tableSubset([
    'AvatarConfig',
    'AvatarConfigEnhanced',
    'AvatarConfigLD',
    'AvatarEnhancedSkill',
    'AvatarEnhancedSkillTree',
    'AvatarEnhancedRank',
    'AvatarEnhancedHintConfig',
    'AvatarEnhancedSeason',
    'AvatarUltraSkillConfig',
    'AvatarStatusConfig',
    'MultiplePathAvatarConfig',
    'FateRinOwner',
    'ItemConfigAvatar',
    'AvatarBaseType',
    'DamageType',
    'AvatarSkillConfig',
    'AvatarSkillLink',
    'AvatarSpecialSkillTree',
    'AvatarSkillTreeConfig',
    'AvatarRankConfig',
    'AvatarPromotionConfig',
    'AvatarPropertyConfig',
    'AvatarServantConfig',
    'AvatarServantSkillConfig',
    'AvatarServantSkillLink',
    'AvatarGlobalBuffConfig',
    'AvatarSeriesSkill',
    'AvatarExRankConfig',
    'AvatarEquipRecommend',
    'AvatarRelicRecommend',
    'EquipmentConfig',
    'RelicSetConfig',
    'RelicDataInfo',
    'ExtraEffectConfig'
  ]);
  characterDomainSource.AvatarSkillConfigLD = ldTables.AvatarSkillConfigLD;
  const characterBuild = buildCharacterDomain({ tables: characterDomainSource });
  const characterDomains = characterBuild.characters;
  validateSignatures(signatures.index, characterDomains, lightConeDomains);
  const enhancementBuild = buildEnhancementComparisons(characterDomainSource, characterDomains);
  const enhancementComparisonIds = enhancementBuild.comparisons.map(({ avatarId }) => avatarId);
  const enhancementSkillRows = comparisonSkillRows(characterDomainSource);
  const teamRecommendations = buildCharacterTeamRecommendations(
    tables.TeamBuildConfig,
    tables.TeamBuildGroupConfig,
    new Set(characterDomains.map(({ id }) => id))
  );
  const ratingV2Profiles = await buildRatingV2Profiles(root, tables, commit);
  const training = buildTrainingDomain(tables, characterDomains);
  const extraEffectsById = new Map(
    characterBuild.extraEffects.map((effect) => [effect.id, effect])
  );
  for (const domain of characterDomains) {
    const references = new Set(
      [...domain.profiles.base.skills, ...(domain.profiles.enhanced?.skills ?? [])].flatMap(
        (skill) => skill.extraEffectIds
      )
    );
    for (const trace of [
      ...domain.profiles.base.traces,
      ...(domain.profiles.enhanced?.traces ?? [])
    ])
      for (const id of trace.extraEffectIds ?? []) references.add(id);
    for (const eidolon of [
      ...domain.profiles.base.eidolons,
      ...(domain.profiles.enhanced?.eidolons ?? []),
      ...domain.profiles.base.exEidolons,
      ...(domain.profiles.enhanced?.exEidolons ?? [])
    ])
      for (const id of eidolon.extraEffectIds) references.add(id);
    for (const id of references)
      if (!extraEffectsById.has(id))
        throw new Error(`角色 ${domain.id} 引用了未知 ExtraEffect ${id}`);
  }
  const energyEvidence = new Map<string, EnemySkillEnergyAudit>();
  const damageDiagnostics = new Map<string, number>();
  const numericValueDiagnostics = new Map<string, number>();
  const enemySkillDetails = await buildEnemySkillDetails(
    root,
    tables,
    (_monsterId, _skillId, reason) =>
      damageDiagnostics.set(reason, (damageDiagnostics.get(reason) ?? 0) + 1),
    undefined,
    (monsterId, skillId, audit) => energyEvidence.set(`${monsterId}:${skillId}`, audit),
    (_monsterId, _skillId, reason) =>
      numericValueDiagnostics.set(reason, (numericValueDiagnostics.get(reason) ?? 0) + 1)
  );
  const enemyDomainBuild = buildEnemyDomain({
    tables: tableSubset([
      'MonsterTemplateConfig',
      'MonsterCamp',
      'MonsterConfig',
      'MonsterSkillConfig',
      'MonsterStatusConfig',
      'DamageType',
      'HardLevelGroup',
      'EliteGroup'
    ]),
    skillDetails: enemySkillDetails
  });
  const enemyStatusNamesById = new Map(
    (tables.MonsterStatusConfig ?? []).flatMap((row) => {
      const nameSource = textSource(row.StatusName);
      return nameSource ? [[String(row.StatusID), nameSource] as const] : [];
    })
  );
  console.log('构建 Endgame 敌方实例与精确 HP…');
  // Normalize and validate every required relation before replacing the last known-good output.
  const endgameDomain = await buildEndgameDomain(root);
  const namesByLocale = new Map(
    await Promise.all(
      localeRuntimes.map(
        async (runtime) =>
          [runtime.config.locale, await deriveCharacterNames(root, commit, runtime.text)] as const
      )
    )
  );
  const aliases = candidate ? path.join(candidate, 'player-aliases.json') : undefined;
  if (candidate && aliases) {
    const official = path.join(candidate, 'official-names.json');
    const baseNames = namesByLocale.get(locale.locale)!;
    await writeFile(official, serializeCharacterNames(baseNames.snapshot), 'utf8');
    await copyFile(playerAliasesPath, aliases);
    await syncPlayerAliasSkeleton({ official, aliases });
  }
  const maintainedPlayerAliases = await loadPlayerAliases(aliases);

  const projectLocale = async (runtime: (typeof localeRuntimes)[number]) => {
    const skillTagDiagnostics = new Map<string, CharacterSkillTagDiagnostic>();
    const config: LocaleConfig = runtime.config;
    const variantResolver = await createTextResolver(config, runtime.textMap);
    const withVariants = <T extends object>(project: (resolver: typeof runtime.text) => T) =>
      projectWithTrailblazerText(runtime.text, variantResolver, project);
    const siteMessages = siteMessageCatalogs[config.siteMessageLocale];
    const projectionPolicy = getLocaleProjectionPolicy(config.locale);
    const gameLabels = projectGameLabels(tables, runtime.text);
    assertGameLabels(gameLabels, config.locale);
    const relicProperties: RelicProperty[] = relicPropertyDefinitions.map(
      ({ nameSource, ...definition }) => ({
        ...definition,
        name: tr(
          runtime,
          nameSource,
          source('relic-property', definition.propertyType, 'PropertyNameRelic'),
          definition.propertyType
        )
      })
    );
    const relics = relicDomains.map((domain) =>
      withVariants((resolver) =>
        projectRelic(domain, {
          slotLabels: gameLabels.relicSlots,
          locale: config.locale,
          resolver,
          categoryLabels: {
            cavern: siteMessages.relic_category_cavern,
            planar: siteMessages.relic_category_planar
          },
          unavailableEffectDescription: siteMessages.relic_effect_description_unavailable,
          formatEffectSummary: (required, description) =>
            siteMessages.relic_effect_summary
              .replace('{required}', String(required))
              .replace('{description}', description)
        })
      )
    );
    const relicCatalog: RelicCatalogEntry[] = relics.map((relic) => {
      const catalog: Partial<typeof relic> = { ...relic };
      delete catalog.kind;
      delete catalog.effects;
      delete catalog.pieces;
      delete catalog.sources;
      delete catalog.trailblazerText;
      return {
        ...(catalog as RelicCatalogEntry),
        ...catalogTrailblazerText(relic, Object.keys(catalog))
      };
    });
    const charactersById = new Map(characterDomains.map((character) => [character.id, character]));
    const characters: Character[] = characterDomains.map((domain) =>
      withVariants((resolver) =>
        projectCharacter(domain, {
          charactersById,
          locale: config.locale,
          resolver,
          extraEffectsById,
          skillCategoryLabels: projectionPolicy.skillCategoryLabels,
          onSkillTagDiagnostic: (diagnostic) => {
            skillTagDiagnostics.set(JSON.stringify(diagnostic), diagnostic);
            if (diagnostic.effectCode && !isKnownSkillEffect(diagnostic.effectCode))
              unknownSkillEffects.add(diagnostic.effectCode);
          }
        })
      )
    );
    const characterViewsById = new Map(characters.map((character) => [character.id, character]));
    const lightCones = lightConeDomains.map((domain) =>
      withVariants((resolver) =>
        projectLightCone(domain, { locale: config.locale, resolver, characterViewsById })
      )
    );
    const lightConeCatalog: CatalogEntry[] = lightCones.map((lightCone) => {
      const catalog: Partial<typeof lightCone> = { ...lightCone };
      delete catalog.kind;
      delete catalog.signatureCharacter;
      delete catalog.story;
      delete catalog.passive;
      delete catalog.baseStats;
      delete catalog.trailblazerText;
      return {
        ...(catalog as CatalogEntry),
        ...catalogTrailblazerText(lightCone, Object.keys(catalog))
      };
    });
    const enhancementComparisons = enhancementBuild.comparisons.map((comparison) =>
      projectEnhancementComparison(
        comparison,
        charactersById.get(comparison.avatarId)!,
        characterViewsById.get(comparison.avatarId)!,
        runtime.text,
        enhancementSkillRows
      )
    );
    const characterNames = namesByLocale.get(config.locale)!;
    const characterCatalog: CatalogEntry[] = characters.map(
      ({
        id,
        name,
        baseName,
        description,
        rarity,
        path,
        pathName,
        element,
        elementName,
        trailblazerText
      }) => ({
        id,
        name,
        baseName,
        description,
        rarity,
        path,
        pathName,
        element,
        elementName,
        ...(characterNames.snapshot.characters[id]?.officialAliases.length
          ? {
              searchAliases: characterNames.snapshot.characters[id].officialAliases.map(
                ({ value }) => value
              )
            }
          : {}),
        ...catalogTrailblazerText({ trailblazerText }, [
          'name',
          'baseName',
          'description',
          'pathName',
          'elementName'
        ])
      })
    );
    const projectedCharacterNames = new Map(
      characters.map((character) => [character.id, character])
    );
    for (const [id, names] of Object.entries(characterNames.snapshot.characters)) {
      const projected = projectedCharacterNames.get(id);
      if (!projected || names.canonicalName !== gameTextToPlain(projected.name))
        throw new Error(
          `[${config.locale}] Character ${id} canonical name mismatch: ${names.canonicalName} != ${projected ? gameTextToPlain(projected.name) : '<missing>'}`
        );
    }
    const officialCharacterNames = {
      ...characterNames.snapshot,
      characters: Object.fromEntries(
        Object.entries(characterNames.snapshot.characters).map(([id, names]) => [
          id,
          { ...names, canonicalName: gameTextToPlain(projectedCharacterNames.get(id)!.name) }
        ])
      )
    };
    const enemyAudit = structuredClone(enemyDomainBuild.audit);
    const projectedEnemies = projectEnemies(enemyDomainBuild.enemies, {
      resolver: runtime.text,
      extraEffectsById,
      statusNamesById: enemyStatusNamesById,
      elementNameFallbacks: projectionPolicy.elementLabels,
      specialResistanceLabels: projectionPolicy.specialResistanceLabels,
      enemyNameFallback: projectionPolicy.enemyName,
      skillNameFallback: projectionPolicy.skillName,
      onDescriptionDiagnostics: (entity, id, diagnostics) =>
        collectDescriptionDiagnostics(runtime, entity, id, diagnostics),
      onUnresolvedExtraEffect: (enemyId, skillId, extraEffectId) =>
        enemyAudit.unresolvedExtraEffects.push({ enemyId, skillId, extraEffectId })
    });
    const enemies = projectedEnemies.enemies;
    const enemyCatalog = projectedEnemies.catalog;
    const endgame = projectEndgame(endgameDomain, {
      resolver: runtime.text,
      enemyNamesByMonsterId: new Map(
        enemies.flatMap(({ monsters }) => monsters.map(({ monsterId, name }) => [monsterId, name]))
      ),
      extraEffectsById
    });
    const searchInputs: SearchBuildInputs = {
      official: officialCharacterNames,
      catalogs: {
        character: characterCatalog.map(({ id, name }) => ({ id, name })),
        'light-cone': lightConeCatalog.map(({ id, name }) => ({ id, name })),
        relic: relicCatalog.map(({ id, name }) => ({ id, name })),
        enemy: enemyCatalog.map(({ id, name, variants }) => ({ id, name, variants }))
      },
      endgameTargets: collectEndgameSearchTargets(
        endgame.datasets,
        new Map(enemyCatalog.map(({ id, name }) => [id, name]))
      )
    };
    const globalSearchIndex = buildSearchDocuments(
      searchInputs,
      config.locale,
      config.locale === 'zh-CN'
        ? { kind: 'maintained', value: maintainedPlayerAliases }
        : { kind: 'none' }
    );
    const homepageCatalogs = {
      characters: characterCatalog,
      'light-cones': lightConeCatalog,
      relics: relicCatalog,
      enemies: enemyCatalog
    };
    // AvatarConfig is already merged with LD by the shared source loader.
    const identityIds = extractHomepageIds({ ...tables, AvatarConfigLD: [] });
    for (const category of homepageCategories) {
      if (
        JSON.stringify(identityIds[category]) !==
        JSON.stringify(sortedIds(homepageCatalogs[category].map(({ id }) => id)))
      )
        throw new Error(`Homepage identity extractor differs from catalog: ${category}`);
    }
    const homepage = buildHomepageVersionData(
      homepageBaseline,
      identityIds,
      sourceMetadata.gameVersion
    );
    assertHomepageVersionData(homepage, homepageCatalogs);
    const occurrenceInput = {
      locale: config.locale,
      datasets: endgame.datasets,
      enemies,
      presentation: projectionPolicy.endgameView
    };
    const occurrenceShards = buildEndgameOccurrenceShards({
      ...occurrenceInput,
      targets: globalSearchIndex.endgameTargets
    });
    const enemyOccurrences = buildEnemyOccurrenceShards(occurrenceInput);
    return {
      config,
      skillTagDiagnostics: [...skillTagDiagnostics.values()],
      gameLabels,
      runtime,
      materials: projectMaterials(training.materials, config.locale, runtime.text),
      materialDetails: projectMaterialDetails(
        training.materials,
        config.locale,
        runtime.text,
        variantResolver
      ),
      catalogs: {
        characters: characterCatalog,
        'light-cones': lightConeCatalog,
        relics: relicCatalog,
        enemies: enemyCatalog
      },
      details: { characters, 'light-cones': lightCones, relics, enemies },
      enhancementComparisons,
      playerLightConeDetails: projectPlayerLightConeDetails(lightCones, {
        locale: config.locale,
        resolver: runtime.text
      }),
      relicProperties,
      endgame,
      searchInputs,
      globalSearchIndex,
      occurrenceShards,
      enemyOccurrences,
      homepage,
      enemyAudit
    };
  };
  const projections = await Promise.all(localeRuntimes.map(projectLocale));
  const baseProjection = projections.find(({ config }) => config.locale === locale.locale)!;
  const structuralParity = Object.fromEntries(
    projections
      .filter(({ config }) => config.locale !== locale.locale)
      .map((projection) => [
        projection.config.locale,
        assertCrossLocaleStructuralParity(baseProjection, projection)
      ])
  );
  assertEnemyOccurrenceParity(projections[0].enemyOccurrences, projections[1].enemyOccurrences);
  const nextGeneratedRoot = candidate ? path.join(candidate, 'generated') : `${generatedRoot}.next`;
  const nextStaticGeneratedRoot = candidate
    ? path.join(candidate, 'static-generated')
    : `${staticGeneratedRoot}.next`;
  await resetDirectory(nextGeneratedRoot);
  await resetDirectory(nextStaticGeneratedRoot);
  await mkdir(auditRoot, { recursive: true });

  const artifacts: Record<string, GeneratedArtifactMetadata> = {};
  const writeArtifact = async (
    root: string,
    relative: string,
    value: unknown,
    metadata: Pick<GeneratedArtifactMetadata, 'locale'> = {},
    logicalPath = relative
  ): Promise<void> => {
    const serialized = `${JSON.stringify(value)}\n`;
    await writeJson(path.join(root, ...relative.split('/')), value);
    const schemaVersion =
      value && typeof value === 'object' && 'schemaVersion' in value
        ? Number((value as { schemaVersion: unknown }).schemaVersion)
        : undefined;
    artifacts[logicalPath] = {
      bytes: Buffer.byteLength(serialized),
      sha256: createHash('sha256').update(serialized).digest('hex'),
      ...metadata,
      ...(Number.isSafeInteger(schemaVersion) ? { schemaVersion } : {})
    };
  };
  const writeViewArtifacts = async (projection: (typeof projections)[number]): Promise<void> => {
    const projectedLocale = projection.config.locale;
    for (const { comparison } of projection.enhancementComparisons)
      await writeArtifact(
        nextGeneratedRoot,
        enhancementComparisonArtifact(projectedLocale, comparison.avatarId),
        comparison,
        { locale: projectedLocale }
      );
    for (const category of Object.keys(projection.catalogs)) {
      const catalog = projection.catalogs[category as keyof typeof projection.catalogs];
      await writeArtifact(
        nextGeneratedRoot,
        `views/${projectedLocale}/catalogs/${category}.json`,
        catalog,
        {
          locale: projectedLocale
        }
      );
      for (const detail of projection.details[category as keyof typeof projection.details]) {
        const id = 'template' in detail ? detail.template.monsterTemplateId : detail.id;
        await writeArtifact(
          nextGeneratedRoot,
          `views/${projectedLocale}/details/${category}/${id}.json`,
          detail,
          { locale: projectedLocale }
        );
      }
    }
    await writeArtifact(
      nextGeneratedRoot,
      `views/${projectedLocale}/catalogs/relic-properties.json`,
      projection.relicProperties,
      { locale: projectedLocale }
    );
    await writeArtifact(
      nextGeneratedRoot,
      `views/${projectedLocale}/catalogs/game-labels.json`,
      projection.gameLabels,
      { locale: projectedLocale }
    );
    for (const [mode, dataset] of Object.entries(projection.endgame.datasets))
      await writeArtifact(
        nextGeneratedRoot,
        `views/${projectedLocale}/endgame/${mode}.json`,
        dataset,
        {
          locale: projectedLocale
        }
      );
    await writeArtifact(
      nextGeneratedRoot,
      `views/${projectedLocale}/homepage.json`,
      projection.homepage,
      {
        locale: projectedLocale
      }
    );
    await writeArtifact(
      nextGeneratedRoot,
      `views/${projectedLocale}/search-inputs.json`,
      projection.searchInputs,
      { locale: projectedLocale }
    );
    await writeArtifact(
      nextStaticGeneratedRoot,
      `${projectedLocale}/search.json`,
      projection.globalSearchIndex,
      { locale: projectedLocale },
      `static/generated/${projectedLocale}/search.json`
    );
    await writeArtifact(
      nextStaticGeneratedRoot,
      `${projectedLocale}/player-equipment.json`,
      buildPlayerEquipmentCatalog(
        projectedLocale,
        projection.catalogs['light-cones'],
        projection.details.relics
      ),
      { locale: projectedLocale },
      `static/generated/${projectedLocale}/player-equipment.json`
    );
    for (const lightCone of projection.playerLightConeDetails) {
      const filename = `${projectedLocale}/player-light-cones/${lightCone.id}.json`;
      await writeArtifact(
        nextStaticGeneratedRoot,
        filename,
        lightCone,
        { locale: projectedLocale },
        `static/generated/${filename}`
      );
    }
    for (const [id, shard] of Object.entries(projection.enemyOccurrences))
      await writeArtifact(
        nextGeneratedRoot,
        `views/${projectedLocale}/enemy-occurrences/${id}`,
        shard,
        { locale: projectedLocale }
      );
    if (projectedLocale === 'en')
      for (const [targetId, shard] of Object.entries(projection.occurrenceShards))
        await writeArtifact(
          nextGeneratedRoot,
          `views/${projectedLocale}/endgame-occurrences/${targetId}`,
          shard,
          { locale: projectedLocale }
        );
  };
  await writeArtifact(nextGeneratedRoot, 'runtime/player.json', playerRuntimeData);
  const playerReferences = buildPlayerReferences(playerRuntimeData, ratingV2Profiles);
  await writeArtifact(nextGeneratedRoot, PLAYER_REFERENCE_URLS_ARTIFACT, playerReferences.urls);
  for (const { file, value } of playerReferences.assets)
    await writeArtifact(nextStaticGeneratedRoot, file, value, {}, `static/generated/${file}`);
  await writeArtifact(nextGeneratedRoot, TEAM_RECOMMENDATIONS_ARTIFACT, teamRecommendations);
  await writeArtifact(nextGeneratedRoot, 'runtime/relic-rating-v2.json', ratingV2Profiles);
  await writeArtifact(
    nextGeneratedRoot,
    'runtime/relic-score-recommendations.json',
    Object.fromEntries(
      characterDomains.map((character) => [
        character.id,
        {
          avatarId: character.id,
          cavernSetIds: character.equipmentRecommendation.cavernSetIds,
          planarSetIds: character.equipmentRecommendation.planarSetIds,
          mainStatOptions: character.equipmentRecommendation.mainStatOptions,
          subStatPropertyTypes: character.equipmentRecommendation.subStatPropertyTypes
        }
      ])
    )
  );
  validateTrainingBundle(
    training,
    projections.map((projection) => projection.materials)
  );
  await writeArtifact(
    nextStaticGeneratedRoot,
    'training/shared.json',
    training.shared,
    {},
    'static/generated/training/shared.json'
  );
  for (const character of training.characters)
    await writeArtifact(
      nextStaticGeneratedRoot,
      `training/characters/${character.avatarId}.json`,
      character,
      {},
      `static/generated/training/characters/${character.avatarId}.json`
    );
  for (const lightCone of training.lightCones)
    await writeArtifact(
      nextStaticGeneratedRoot,
      `training/light-cones/${lightCone.equipmentId}.json`,
      lightCone,
      {},
      `static/generated/training/light-cones/${lightCone.equipmentId}.json`
    );
  for (const projection of projections) {
    validateMaterialDetails(projection.materialDetails, projection.materials);
    await writeViewArtifacts(projection);
    await writeArtifact(
      nextStaticGeneratedRoot,
      `${projection.config.locale}/materials.json`,
      projection.materials,
      { locale: projection.config.locale },
      `static/generated/${projection.config.locale}/materials.json`
    );
    await writeArtifact(
      nextStaticGeneratedRoot,
      `${projection.config.locale}/material-details.json`,
      projection.materialDetails,
      { locale: projection.config.locale },
      `static/generated/${projection.config.locale}/material-details.json`
    );
  }
  const countsOf = (projection: (typeof projections)[number]) => ({
    characters: projection.details.characters.length,
    lightCones: projection.details['light-cones'].length,
    relics: projection.details.relics.length,
    relicProperties: projection.relicProperties.length,
    enemies: projection.details.enemies.length
  });
  const localeManifest = Object.fromEntries(
    projections.map((projection) => {
      const localeArtifacts = Object.values(artifacts).filter(
        ({ locale: artifactLocale }) => artifactLocale === projection.config.locale
      );
      return [
        projection.config.locale,
        {
          textMapCode: projection.config.textMapCode,
          textMapDigest: projection.runtime.textMapDigest,
          counts: countsOf(projection),
          endgame: projection.endgame.audit.summary,
          enemyOccurrences: Object.fromEntries(
            Object.entries(projection.enemyOccurrences).map(([id, shard]) => [
              id,
              Object.keys(shard.variants)
            ])
          ),
          search: {
            documents: projection.globalSearchIndex.documents.length,
            endgameTargets: projection.globalSearchIndex.endgameTargets.length,
            occurrenceReferences: projection.globalSearchIndex.endgameTargets.reduce(
              (sum, entry) => sum + entry.occurrences.length,
              0
            ),
            occurrenceShards: Object.keys(projection.occurrenceShards).length
          },
          localization: localizationHealthTotals(projection.runtime.text.getLocalizationHealth()),
          artifacts: {
            files: localeArtifacts.length,
            bytes: localeArtifacts.reduce((sum, entry) => sum + entry.bytes, 0)
          }
        }
      ];
    })
  ) as DataManifest['locales'];

  const routes = {
    characters: baseProjection.details.characters.map((item) => item.id),
    'light-cones': baseProjection.details['light-cones'].map((item) => item.id),
    relics: baseProjection.details.relics.map((item) => item.id),
    enemies: baseProjection.details.enemies.map(({ template }) => template.monsterTemplateId)
  };
  const { routePaths } = buildGeneratedRouteInventory(
    routes,
    baseProjection.endgame.datasets,
    enhancementComparisonIds
  );
  const manifestWithoutRevision: Omit<DataManifest, 'dataRevision'> = {
    schemaVersion: DATA_MANIFEST_SCHEMA_VERSION,
    signatureInput: signatures.metadata,
    ratingV2PolicyInput: (await readRatingV2PolicyInput()).metadata,
    ratingV2BenchmarkInput: await readRatingV2BenchmarkInput(),
    playerProbabilityDigest: PLAYER_PROBABILITY_DIGEST,
    sourceCommit: commit,
    sourceVersion,
    ...gameVersion,
    generatedLocales: generatedLocales.map(({ locale }) => locale),
    publicLocale: locale.locale,
    publicLocales: getPublicLocales().map(({ locale }) => locale),
    routePaths,
    enhancementComparisonIds,
    locales: localeManifest,
    artifacts,
    counts: countsOf(baseProjection),
    routes,
    endgame: baseProjection.endgame.audit.summary
  };
  const manifest: DataManifest = {
    ...manifestWithoutRevision,
    dataRevision: computeDataRevision(manifestWithoutRevision)
  };
  for (const projection of projections) {
    const health = projection.runtime.text.getLocalizationHealth();
    assertValidationReport(
      mergeValidationReports(
        validateLocalizationHealth(projection.config.locale, projection.config.textMapCode, health),
        validateRelationAudits({
          specialEffects: specialEffectLinks.audit.diagnostics,
          avatarSpecialSkills: avatarSpecialSkillTreeAudit.diagnostics,
          enemies: projection.enemyAudit
        }),
        validateProductProjection(manifest, {
          locale: projection.config.locale,
          catalogs: projection.catalogs,
          details: projection.details,
          relicProperties: projection.relicProperties,
          endgame: projection.endgame.datasets,
          search: projection.globalSearchIndex,
          occurrenceShards: projection.occurrenceShards
        })
      ),
      `[${projection.config.locale}] generated product invariants`
    );
  }
  await verifyGeneratedArtifacts(artifacts, nextGeneratedRoot, nextStaticGeneratedRoot);
  const englishProjection = projections.find(({ config }) => config.locale === 'en')!;
  const englishCjk = await auditEnglishCjk({
    generatedViewRoot: path.join(nextGeneratedRoot, 'views', 'en'),
    staticLocaleRoot: path.join(nextStaticGeneratedRoot, 'en'),
    siteMessages: siteMessageCatalogs.en,
    textMap: englishProjection.runtime.textMap
  });
  assertEnglishCjkReport(englishCjk);
  await writeJson(path.join(nextGeneratedRoot, 'manifest.json'), manifest);
  if (candidate) return manifest;
  await publishGeneratedTrees(nextGeneratedRoot, nextStaticGeneratedRoot);
  await writeJson(path.join(auditRoot, 'latest.json'), {
    ...manifest,
    generatedAt: new Date().toISOString(),
    upstreamTables: Object.fromEntries([
      ...tableNames.map((name) => [name, regularTables[name].length] as const),
      ...ldTableNames.map((name) => [name, ldTables[name].length] as const)
    ]),
    textDiagnostics: baseRuntime.text.getDiagnostics(),
    descriptionDiagnostics: baseRuntime.descriptionDiagnostics,
    trainingAudit: auditTrainingDomain(training),
    skillCombatAudit: {
      unknownEffects: [...unknownSkillEffects].sort(),
      unsupportedHiddenDiscriminants: characterBuild.unsupportedHiddenSkillDiscriminants
    },
    avatarSpecialSkillTreeAudit,
    enhancementComparisonAssociations: enhancementBuild.diagnostics,
    specialEffectAudit: specialEffectLinks.audit,
    enemyAudit: baseProjection.enemyAudit,
    enemySkillDamageDiagnostics: Object.fromEntries(damageDiagnostics),
    enemySkillStaticValueDiagnostics: Object.fromEntries(numericValueDiagnostics),
    enemySkillEnergyAudit: summarizeEnemySkillEnergy(
      projections.map(({ config, details }) => ({
        locale: config.locale,
        enemies: details.enemies
      })),
      energyEvidence
    ),
    endgameAudit: baseProjection.endgame.audit,
    missingTextAudit: baseRuntime.missingText.getSummary(),
    localeAudits: Object.fromEntries(
      projections.map((projection) => [
        projection.config.locale,
        {
          textDiagnostics: projection.runtime.text.getDiagnostics(),
          skillTags: projection.skillTagDiagnostics,
          descriptionDiagnostics: projection.runtime.descriptionDiagnostics,
          enhancementComparison: projection.enhancementComparisons.flatMap(
            ({ diagnostics }) => diagnostics
          ),
          missingTextAudit: projection.runtime.missingText.getSummary(),
          enemyAudit: projection.enemyAudit,
          endgameAudit: projection.endgame.audit,
          localizationHealth: projection.runtime.text.getLocalizationHealth()
        }
      ])
    ),
    structuralParity,
    englishCjk,
    notes: {
      images: '上游仅包含 SpriteOutput 路径，不包含图片二进制文件。',
      license: '上游仓库未检测到 LICENSE 或 NOTICE，生成数据不提交。'
    }
  });
  if (unknownSkillEffects.size)
    console.warn(`数据警告：未知 SkillEffect：${[...unknownSkillEffects].sort().join(', ')}`);
  if (specialEffectLinks.audit.diagnostics.length)
    console.warn(
      `数据警告：Character Special Effect relation 存在 ${specialEffectLinks.audit.diagnostics.length} 条诊断，详见 data/audit/latest.json。`
    );
  if (avatarSpecialSkillTreeAudit.diagnostics.length)
    console.warn(
      `数据警告：AvatarSpecialSkillTree relation 存在 ${avatarSpecialSkillTreeAudit.diagnostics.length} 条诊断，详见 data/audit/latest.json。`
    );
  console.log(`同步完成：${JSON.stringify(manifest.counts)}`);
  return manifest;
}

if (path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1])) {
  const [mode, directory, extra] = process.argv.slice(2);
  const candidate = directory && path.resolve(directory);
  if (
    mode &&
    (mode !== '--candidate' ||
      !candidate ||
      extra ||
      path.dirname(candidate) !== path.join(siteRoot, '.upstream') ||
      !path.basename(candidate).startsWith('.upstream-candidate-'))
  )
    throw new Error('Invalid data sync candidate workspace');
  await syncData(candidate || undefined);
}
