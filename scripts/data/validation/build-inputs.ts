import type { GameLabels } from '../../../src/lib/domain/game-labels.js';
import { assertGameLabels } from '../projection/game-labels.js';
import { readSignatures, validateSignatures } from '../signatures.js';
import {
  assertEnemyOccurrenceParity,
  validateEnemyOccurrenceProjection
} from './enemy-occurrences.js';
import {
  assertEnemyOccurrenceShard,
  type EnemyOccurrenceShard
} from '../../../src/lib/domain/enemy-occurrences.js';
import { ENDGAME_SCHEMA_VERSION } from '../../../src/lib/domain/endgame.js';
import { assertSummonArtifacts } from './endgame-summons.js';
import { assertEndgameObjectives } from './endgame-objectives.js';
import type { Character, LightCone } from '../../../src/lib/domain/types.js';
import type { EnhancementComparison } from '../../../src/lib/domain/enhancement-comparison.js';
import {
  assertComparisonProfileReferences,
  assertEnhancementComparison,
  comparisonProfileIds
} from './enhancement-comparison.js';
import { enemyDetailHref } from '../../../src/lib/domain/enemy-view.js';
import { gameTextToPlain } from '../../../src/lib/domain/game-text.js';
import { enemySearchAliases } from '../search-documents.js';
import type { Enemy, EnemyCatalogEntry } from '../../../src/lib/domain/types.js';
import { assertEnemyArtifact, assertEnemyConsumerClosure } from './enemies.js';
import { assertHomepageVersionData, homepageCategories } from '../homepage.js';
import type { HomepageVersionData } from '../../../src/lib/domain/types.js';
import {
  assertCharacterTrainingData,
  assertLightConeTrainingData,
  assertMaterialCatalog,
  assertMaterialDetailCatalog,
  validateMaterialDetails,
  assertTrainingSharedData,
  validateTrainingBundle
} from '../../../src/lib/domain/training/validation.js';
import type {
  CharacterTrainingData,
  LightConeTrainingData,
  MaterialCatalog,
  MaterialDetailCatalog,
  TrainingSharedData
} from '../../../src/lib/domain/training/types.js';
import type { DataManifest, GeneratedArtifactMetadata } from '../../../src/lib/domain/types.js';
import type { EndgameDatasetByMode, EndgameMode } from '../../../src/lib/domain/endgame.js';
import { getEndgamePeriodPresentation } from '../../../src/lib/i18n/endgame.js';
import { buildPeriodMetadata, ENDGAME_MODES } from '../../../src/lib/domain/endgame-view.js';
import {
  GLOBAL_SEARCH_SCHEMA_VERSION,
  type EndgameOccurrenceShard
} from '../../../src/lib/domain/search-index.js';
import {
  computeDataRevision,
  readDataManifest,
  validateGeneratedArtifacts,
  type GeneratedArtifactValidationSummary
} from '../generated-artifacts.js';
import { assertPlayerRuntimeData } from '../../../src/lib/player/runtime-data.js';
import { parsePlayerLightConeDetails } from '../../../src/lib/player/equipment-client.js';
import { assertRelicScoreRecommendations } from '../../../src/lib/relic-score/recommendations.js';
import {
  assertRatingV2Profiles,
  ratingV2SourceDigests,
  readRatingV2PolicyInput
} from '../relic-rating-v2.js';
import { stableJson } from '../stable-json.js';
import {
  getGeneratedLocales,
  getPublicLocale,
  getPublicLocales,
  type Locale
} from '../locale-registry.js';
import {
  assertDataRoot,
  generatedRoot as defaultGeneratedRoot,
  resolveDataRoot,
  staticGeneratedRoot as defaultStaticGeneratedRoot
} from '../paths.js';
import {
  readPreparedSourceMetadata,
  readTextMapWithDigest,
  type PreparedSourceMetadata
} from '../source-metadata.js';
import { buildGeneratedRouteInventory } from '../routes.js';
import { assertTrailblazerTextVariants } from '../projection/trailblazer-text.js';
import {
  TEAM_RECOMMENDATIONS_ARTIFACT,
  TEAM_RECOMMENDATIONS_SCHEMA_VERSION
} from '../../../src/lib/domain/team-recommendation.js';
import { assertCharacterTeamRecommendations } from '../team-recommendations.js';

const ROUTE_CATEGORIES = ['characters', 'light-cones', 'relics', 'enemies'] as const;
type RouteCategory = (typeof ROUTE_CATEGORIES)[number];

export interface BuildInputValidationOptions {
  env?: NodeJS.ProcessEnv;
  generatedRoot?: string;
  staticGeneratedRoot?: string;
  sourceRoot?: string;
  sourceMetadata?: PreparedSourceMetadata;
  expectedCommit?: string;
  signatureFile?: string;
  ratingV2PolicyFile?: string;
}

export interface BuildInputValidationContext {
  manifest: DataManifest;
  rawRoot: string;
  textMaps: Record<Locale, Record<string, string>>;
  artifacts: GeneratedArtifactValidationSummary;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function assertEndgamePlacements(groups: unknown[], label: string, mode: EndgameMode) {
  function records(value: unknown, location: string): Record<string, unknown>[] {
    if (!Array.isArray(value) || !value.every(isRecord))
      throw new Error(`${label} ${location} must be an array of records`);
    return value;
  }
  function enemies(value: unknown, location: string) {
    for (const [index, enemy] of records(value, location).entries()) {
      const at = `${location}[${index}]`;
      if (
        !Number.isSafeInteger(enemy.monsterId) ||
        !isRecord(enemy.hp) ||
        !isRecord(enemy.mechanics) ||
        !Array.isArray(enemy.mechanics.summons)
      )
        throw new Error(`${label} ${at} has invalid enemy identity, HP or mechanics`);
    }
  }
  for (const group of records(groups, 'groups')) {
    const groupAt = `group=${group.groupId}`;
    if (group.mode !== mode) throw new Error(`${label} ${groupAt} has invalid mode`);
    for (const encounter of records(group.encounters, `${groupAt}.encounters`)) {
      const encounterAt = `${groupAt} encounter=${encounter.id ?? encounter.configId}`;
      assertEndgameObjectives(
        encounter.challengeObjectives,
        mode,
        `${label} ${encounterAt}`,
        encounter.variant
      );
      for (const battle of records(encounter.battles, `${encounterAt}.battles`)) {
        const battleAt = `${encounterAt} slot=${battle.slot}`;
        for (const stage of records(battle.stages, `${battleAt}.stages`)) {
          const stageAt = `${battleAt} stage=${stage.stageId}`;
          const model = stage.waveModel;
          if (!isRecord(model) || (model.kind !== 'fixed' && model.kind !== 'spawn-sequence'))
            throw new Error(`${label} ${stageAt} has invalid waveModel.kind`);
          for (const wave of records(model.waves, `${stageAt}.waveModel.waves`)) {
            if (model.kind === 'fixed') {
              if (!Number.isSafeInteger(wave.wave))
                throw new Error(`${label} ${stageAt} has invalid fixed wave number`);
              enemies(wave.enemies, `${stageAt} wave=${wave.wave}.enemies`);
            } else {
              if (!Number.isSafeInteger(model.waveGroupId) || !Number.isSafeInteger(wave.waveId))
                throw new Error(`${label} ${stageAt} has invalid spawn-sequence identity`);
              const waveAt = `${stageAt} wave=${wave.waveId}`;
              for (const spawn of records(wave.monsterGroups, `${waveAt}.monsterGroups`)) {
                if (!Number.isSafeInteger(spawn.monsterGroupId))
                  throw new Error(`${label} ${waveAt} has invalid monsterGroupId`);
                enemies(
                  spawn.orderedEnemies,
                  `${waveAt} spawn=${spawn.monsterGroupId}.orderedEnemies`
                );
              }
            }
          }
        }
      }
    }
  }
}

const sourceMacro = /\{(?:[FM]#|NICKNAME\}|TextID#|RUBY_[BE]#)|#\{[\w-]+:|#\d+\[(?:i|f\d*)\]/;

function assertNoSourceMacros(value: unknown, location: string): void {
  if (typeof value === 'string') {
    const match = sourceMacro.exec(value);
    if (match) throw new Error(`[game-text] Unresolved source macro at ${location}: ${match[0]}`);
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoSourceMacros(item, `${location}[${index}]`));
  } else if (isRecord(value)) {
    assertTrailblazerTextVariants(value, location);
    for (const [key, item] of Object.entries(value))
      assertNoSourceMacros(item, `${location}.${key}`);
  }
}

function exactSet(left: readonly string[], right: readonly string[]): boolean {
  const normalizedLeft = [...left].sort();
  const normalizedRight = [...right].sort();
  return JSON.stringify(normalizedLeft) === JSON.stringify(normalizedRight);
}

function decimalIds(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`);
  const ids = value.map((entry) => {
    if (!isRecord(entry) || typeof entry.id !== 'string' || !/^\d+$/.test(entry.id))
      throw new Error(`${label} contains an invalid id`);
    return entry.id;
  });
  if (new Set(ids).size !== ids.length) throw new Error(`${label} contains duplicate ids`);
  return ids;
}

function routeIds(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || value.some((id) => typeof id !== 'string' || !/^\d+$/.test(id)))
    throw new Error(`${label} contains invalid route ids`);
  const ids = value as string[];
  if (new Set(ids).size !== ids.length) throw new Error(`${label} contains duplicate route ids`);
  return ids;
}

function localeFromArtifactPath(logicalPath: string): Locale | undefined {
  const match = logicalPath.match(/^(?:views|static\/generated)\/(zh-CN|en)\//);
  return match?.[1] as Locale | undefined;
}

function artifactLocaleSummary(
  manifest: DataManifest,
  locale: Locale
): { files: number; bytes: number } {
  const entries = Object.values(manifest.artifacts).filter(
    (metadata) => metadata.locale === locale
  );
  return {
    files: entries.length,
    bytes: entries.reduce((total, metadata) => total + metadata.bytes, 0)
  };
}

function assertArtifactLocale(logicalPath: string, metadata: GeneratedArtifactMetadata): void {
  const pathLocale = localeFromArtifactPath(logicalPath);
  if (!pathLocale || metadata.locale !== pathLocale)
    throw new Error(`Generated artifact locale mismatch: ${logicalPath}`);
}

export async function validateBuildInputs(
  options: BuildInputValidationOptions = {}
): Promise<BuildInputValidationContext> {
  const env = options.env ?? process.env;
  const generatedRoot = options.generatedRoot ?? defaultGeneratedRoot;
  const staticGeneratedRoot = options.staticGeneratedRoot ?? defaultStaticGeneratedRoot;
  const rawRoot = options.sourceRoot ?? assertDataRoot(resolveDataRoot(env.HSR_DATA_ROOT));
  const manifest = await readDataManifest(generatedRoot);
  const source = options.sourceMetadata ?? (await readPreparedSourceMetadata(rawRoot));
  const expectedCommit = options.expectedCommit ?? env.HSR_EXPECTED_DATA_COMMIT?.trim();

  if (!/^[0-9a-f]{40}$/i.test(manifest.sourceCommit))
    throw new Error('Generated data manifest source commit is invalid');
  if (expectedCommit && manifest.sourceCommit !== expectedCommit)
    throw new Error('Generated data manifest does not match HSR_EXPECTED_DATA_COMMIT');
  if (manifest.sourceCommit !== source.sourceCommit)
    throw new Error('Generated data manifest does not match prepared source HEAD');
  if (manifest.sourceVersion !== source.sourceVersion)
    throw new Error('Generated data manifest sourceVersion does not match prepared source HEAD');
  if (
    manifest.gameVersionFull !== source.gameVersionFull ||
    manifest.gameVersion !== source.gameVersion
  )
    throw new Error('Generated data manifest game version does not match prepared source HEAD');

  const generatedLocales = getGeneratedLocales();
  const publicLocales = getPublicLocales();
  const publicLocale = getPublicLocale();
  if (
    JSON.stringify(manifest.generatedLocales) !==
      JSON.stringify(generatedLocales.map(({ locale }) => locale)) ||
    JSON.stringify(manifest.publicLocales) !==
      JSON.stringify(publicLocales.map(({ locale }) => locale)) ||
    manifest.publicLocale !== publicLocale.locale ||
    manifest.routePaths.some((route) => route.startsWith('/zh-CN') || route.startsWith('/en/'))
  )
    throw new Error('Generated data locale or route registry does not match the current registry');

  const textMaps = Object.fromEntries(
    await Promise.all(
      generatedLocales.map(async ({ locale, textMapCode }) => {
        if (manifest.locales[locale].textMapCode !== textMapCode)
          throw new Error(`Generated data TextMap registry mismatch: ${locale}`);
        const textMap = await readTextMapWithDigest(rawRoot, textMapCode);
        if (manifest.locales[locale].textMapDigest !== textMap.digest)
          throw new Error(`${locale} view TextMap digest is stale`);
        return [locale, textMap.value] as const;
      })
    )
  ) as Record<Locale, Record<string, string>>;

  for (const locale of manifest.generatedLocales) {
    const expected = artifactLocaleSummary(manifest, locale);
    const recorded = manifest.locales[locale].artifacts;
    if (expected.files !== recorded.files || expected.bytes !== recorded.bytes)
      throw new Error(`Generated data locale artifact summary mismatch: ${locale}`);
  }
  if (manifest.dataRevision !== computeDataRevision(manifest))
    throw new Error('Generated data revision is stale');

  const signatures = await readSignatures(options.signatureFile);
  if (stableJson(signatures.metadata) !== stableJson(manifest.signatureInput))
    throw new Error('Stale signature profile');
  const signatureEntity = ({ id, rarity, path, name }: Character | LightCone) => ({
    id,
    rarity: rarity ?? 0,
    pathCode: path ?? '',
    name
  });
  const signatureCharacters = new Map<string, ReturnType<typeof signatureEntity>>();
  const signatureCones = new Map<
    string,
    ReturnType<typeof signatureEntity> & Pick<LightCone, 'signatureCharacter'>
  >();
  const catalogs = Object.fromEntries(
    manifest.generatedLocales.map((locale) => [locale, {}])
  ) as Record<Locale, Partial<Record<RouteCategory, string[]>>>;
  const relicPropertyCounts = new Map<Locale, number>();
  const endgame = Object.fromEntries(
    manifest.generatedLocales.map((locale) => [locale, {}])
  ) as Record<Locale, Partial<Record<EndgameMode, EndgameDatasetByMode[EndgameMode]>>>;
  const enemyDetails = new Map<Locale, Enemy[]>();
  const gameLabels = new Map<Locale, GameLabels>();
  const enemyCatalogs = new Map<Locale, EnemyCatalogEntry[]>();
  const searchTargets = new Map<Locale, string[]>();
  const enemySearchDocuments = new Map<Locale, Map<string, Record<string, unknown>>>();
  const enemySearchInputs = new Map<Locale, unknown>();
  const enemyOccurrences: Record<Locale, Record<string, EnemyOccurrenceShard>> = {
    'zh-CN': {},
    en: {}
  };
  const englishShards = new Map<string, EndgameOccurrenceShard>();
  const playerEquipment = new Map<Locale, { lightCones: string[]; relicSets: string[] }>();

  let trainingShared: TrainingSharedData | undefined;
  const trainingCharacters: CharacterTrainingData[] = [];
  const trainingLightCones: LightConeTrainingData[] = [];
  const materials: MaterialCatalog[] = [];
  const materialDetails: MaterialDetailCatalog[] = [];
  const characterIds = new Set(manifest.routes.characters);
  const enhancementIds = new Set(manifest.enhancementComparisonIds);
  const comparisons: EnhancementComparison[] = [];
  const enhancedProfiles = new Map<
    string,
    Record<'before' | 'after', ReturnType<typeof comparisonProfileIds>>
  >();
  const artifacts = await validateGeneratedArtifacts(
    manifest,
    { generated: generatedRoot, staticGenerated: staticGeneratedRoot },
    {
      async onArtifact(logicalPath, value, metadata) {
        if (/^(?:views|static\/generated)\/(?:zh-CN|en)\//.test(logicalPath))
          assertNoSourceMacros(value, logicalPath);
        const comparisonMatch = logicalPath.match(
          /^views\/(zh-CN|en)\/enhancement-comparisons\/(\d+)\.json$/
        );
        if (comparisonMatch) {
          const [, locale, id] = comparisonMatch;
          assertArtifactLocale(logicalPath, metadata);
          if (!enhancementIds.has(id))
            throw new Error(`[enhancement] Unexpected comparison ${logicalPath}`);
          assertEnhancementComparison(value, locale, id);
          comparisons.push(value);
          return;
        }
        const coneMatch = logicalPath.match(
          /^views\/(zh-CN|en)\/details\/light-cones\/(\d+)\.json$/
        );
        if (coneMatch) {
          const cone = value as LightCone;
          signatureCones.set(coneMatch[1] + ':' + coneMatch[2], {
            ...signatureEntity(cone),
            signatureCharacter: cone.signatureCharacter
          });
          return;
        }
        const characterDetailMatch = logicalPath.match(
          /^views\/(zh-CN|en)\/details\/characters\/(\d+)\.json$/
        );
        if (characterDetailMatch) {
          const [, locale, id] = characterDetailMatch;
          signatureCharacters.set(locale + ':' + id, signatureEntity(value as Character));
          const profiles = (value as Partial<Character>).profiles;
          if (!!profiles?.enhanced !== enhancementIds.has(id))
            throw new Error(`[enhancement] Profile inventory differs for ${locale}:${id}`);
          if (profiles?.enhanced) {
            enhancedProfiles.set(`${locale}:${id}`, {
              before: comparisonProfileIds(profiles.base),
              after: comparisonProfileIds(profiles.enhanced)
            });
          }
        }
        if (logicalPath === TEAM_RECOMMENDATIONS_ARTIFACT) {
          if (
            metadata.locale !== undefined ||
            metadata.schemaVersion !== TEAM_RECOMMENDATIONS_SCHEMA_VERSION
          )
            throw new Error('[TeamBuild] Invalid recommendation artifact metadata');
          assertCharacterTeamRecommendations(value, characterIds);
          return;
        }
        if (/^views\/(zh-CN|en)\/homepage\.json$/.test(logicalPath)) {
          assertArtifactLocale(logicalPath, metadata);
          const homepage = value as HomepageVersionData;
          assertHomepageVersionData(
            homepage,
            Object.fromEntries(
              homepageCategories.map((category) => [
                category,
                manifest.routes[category].map((id) => ({ id }))
              ])
            ) as Record<(typeof homepageCategories)[number], Array<{ id: string }>>
          );
          if (homepage.gameVersion !== manifest.gameVersion)
            throw new Error('Homepage version differs from manifest');
        }
        if (logicalPath.startsWith('static/generated/training/')) {
          if (metadata.locale !== undefined)
            throw new Error('Training cost artifacts must be locale-neutral');
          if (logicalPath === 'static/generated/training/shared.json') {
            assertTrainingSharedData(value);
            trainingShared = value;
          } else if (/^static\/generated\/training\/characters\/\d+\.json$/.test(logicalPath)) {
            assertCharacterTrainingData(value);
            if (!logicalPath.endsWith(`/${value.avatarId}.json`))
              throw new Error('Training character artifact identity mismatch');
            trainingCharacters.push(value);
          } else if (/^static\/generated\/training\/light-cones\/\d+\.json$/.test(logicalPath)) {
            assertLightConeTrainingData(value);
            if (!logicalPath.endsWith(`/${value.equipmentId}.json`))
              throw new Error('Training light cone artifact identity mismatch');
            trainingLightCones.push(value);
          } else throw new Error(`Unknown training artifact: ${logicalPath}`);
          return;
        }
        const materialMatch = logicalPath.match(/^static\/generated\/(zh-CN|en)\/materials\.json$/);
        if (materialMatch) {
          assertArtifactLocale(logicalPath, metadata);
          assertMaterialCatalog(value, materialMatch[1] as Locale);
          materials.push(value);
          return;
        }
        const detailMatch = logicalPath.match(
          /^static\/generated\/(zh-CN|en)\/material-details\.json$/
        );
        if (detailMatch) {
          assertArtifactLocale(logicalPath, metadata);
          assertMaterialDetailCatalog(value, detailMatch[1] as Locale);
          materialDetails.push(value);
          return;
        }
        if (logicalPath === 'runtime/relic-rating-v2.json') {
          if (metadata.locale !== undefined)
            throw new Error('Rating V2 profiles must be locale-neutral');
          const policyInput = await readRatingV2PolicyInput(options.ratingV2PolicyFile);
          const policy = policyInput.value;
          const sourceDigests = await ratingV2SourceDigests(rawRoot);
          if (stableJson(policyInput.metadata) !== stableJson(manifest.ratingV2PolicyInput))
            throw new Error('Rating V2 policy input mismatch');
          assertRatingV2Profiles(value, manifest.routes.characters, manifest.sourceCommit, policy);
          if (stableJson(value.sourceDigests) !== stableJson(sourceDigests))
            throw new Error('Rating V2 source digest mismatch');
          return;
        }
        if (logicalPath === 'runtime/player.json') {
          if (metadata.locale !== undefined)
            throw new Error('Player runtime artifact must be locale-neutral');
          assertPlayerRuntimeData(value);
          return;
        }
        if (logicalPath === PLAYER_REFERENCE_URLS_ARTIFACT) {
          const references = value as Record<string, unknown>;
          if (
            metadata.locale !== undefined ||
            references?.schemaVersion !== 1 ||
            manifest.playerProbabilityDigest !== PLAYER_PROBABILITY_DIGEST
          )
            throw new Error('Invalid player reference inventory');
          for (const name of ['runtime', 'ratings']) {
            const url = references[name];
            if (typeof url !== 'string') throw new Error('Missing player reference URL');
            const match = url.match(
              /^\/generated\/player\/(runtime|ratings)-([a-f0-9]{64})\.json$/
            );
            if (match?.[1] !== name || manifest.artifacts[`static${url}`]?.sha256 !== match[2])
              throw new Error(`Invalid player reference URL: ${url}`);
          }
          return;
        }
        if (logicalPath.startsWith('static/generated/player/')) {
          if (
            metadata.locale !== undefined ||
            !['runtime', 'ratings'].some(
              (name) => logicalPath === `static/generated/player/${name}-${metadata.sha256}.json`
            )
          )
            throw new Error(`Invalid player reference artifact: ${logicalPath}`);
          return;
        }
        if (logicalPath === 'runtime/relic-score-recommendations.json') {
          if (metadata.locale !== undefined)
            throw new Error('Relic score recommendations must be locale-neutral');
          assertRelicScoreRecommendations(value);
          if (!exactSet(Object.keys(value), manifest.routes.characters))
            throw new Error('Relic score recommendation coverage mismatch');
          return;
        }
        assertArtifactLocale(logicalPath, metadata);
        const reverse = logicalPath.match(/^views\/(zh-CN|en)\/enemy-occurrences\/(\d+)$/);
        if (reverse) {
          const locale = reverse[1] as Locale;
          const id = reverse[2];
          assertEnemyOccurrenceShard(
            value,
            locale,
            id,
            manifest.locales[locale].enemyOccurrences[id] ?? []
          );
          enemyOccurrences[locale][id] = value;
          return;
        }
        const enemyDetailMatch = logicalPath.match(
          /^views\/(zh-CN|en)\/details\/enemies\/(\d+)\.json$/
        );
        if (enemyDetailMatch) {
          const locale = enemyDetailMatch[1] as Locale;
          assertEnemyArtifact(value, enemyDetailMatch[2]);
          const details = enemyDetails.get(locale) ?? [];
          details.push(value);
          enemyDetails.set(locale, details);
          return;
        }
        const catalogMatch = logicalPath.match(
          /^views\/(zh-CN|en)\/catalogs\/(characters|light-cones|relics|enemies)\.json$/
        );
        if (catalogMatch) {
          const [, locale, category] = catalogMatch as [string, Locale, RouteCategory];
          catalogs[locale][category] = decimalIds(value, `${locale} ${category} catalog`);
          if (
            category === 'light-cones' &&
            (value as LightCone[]).some((row) => 'signatureCharacter' in row)
          )
            throw new Error('Signature leaked into catalog');
          if (category === 'enemies') enemyCatalogs.set(locale, value as EnemyCatalogEntry[]);
          return;
        }
        const labelsMatch = logicalPath.match(/^views\/(zh-CN|en)\/catalogs\/game-labels\.json$/);
        if (labelsMatch) {
          assertGameLabels(value, logicalPath);
          gameLabels.set(labelsMatch[1] as Locale, value);
          return;
        }
        const propertyMatch = logicalPath.match(
          /^views\/(zh-CN|en)\/catalogs\/relic-properties\.json$/
        );
        if (propertyMatch) {
          if (!Array.isArray(value))
            throw new Error(`${propertyMatch[1]} relic properties invalid`);
          const keys = value.map((entry) =>
            isRecord(entry) && typeof entry.propertyType === 'string' ? entry.propertyType : ''
          );
          if (keys.some((key) => !key) || new Set(keys).size !== keys.length)
            throw new Error(`${propertyMatch[1]} relic properties contain invalid identities`);
          relicPropertyCounts.set(propertyMatch[1] as Locale, value.length);
          return;
        }
        const endgameMatch = logicalPath.match(
          /^views\/(zh-CN|en)\/endgame\/(moc|pf|as|aa)\.json$/
        );
        if (endgameMatch) {
          const [, locale, mode] = endgameMatch as [string, Locale, EndgameMode];
          if (
            !isRecord(value) ||
            value.schemaVersion !== ENDGAME_SCHEMA_VERSION ||
            value.mode !== mode ||
            !Array.isArray(value.groups)
          )
            throw new Error(`${locale} Endgame ${mode} schema or mode mismatch`);
          const groupIds = value.groups.map((group) =>
            isRecord(group) && Number.isSafeInteger(group.groupId) ? Number(group.groupId) : NaN
          );
          if (
            groupIds.some((id) => !Number.isSafeInteger(id)) ||
            new Set(groupIds).size !== groupIds.length
          )
            throw new Error(`${locale} Endgame ${mode} group inventory is invalid`);
          assertEndgamePlacements(value.groups, `${locale} Endgame ${mode}`, mode);
          endgame[locale][mode] = value as unknown as EndgameDatasetByMode[EndgameMode];
          return;
        }
        const searchInputMatch = logicalPath.match(/^views\/(zh-CN|en)\/search-inputs\.json$/);
        if (searchInputMatch) {
          if (!isRecord(value) || !isRecord(value.catalogs) || !Array.isArray(value.catalogs.enemy))
            throw new Error(`Invalid Enemy search inputs: ${logicalPath}`);
          enemySearchInputs.set(searchInputMatch[1] as Locale, value.catalogs.enemy);
          return;
        }
        const searchMatch = logicalPath.match(/^static\/generated\/(zh-CN|en)\/search\.json$/);
        if (searchMatch) {
          const locale = searchMatch[1] as Locale;
          if (
            !isRecord(value) ||
            value.schemaVersion !== GLOBAL_SEARCH_SCHEMA_VERSION ||
            value.locale !== locale ||
            value.sourceCommit !== manifest.sourceCommit ||
            !Array.isArray(value.documents) ||
            !Array.isArray(value.endgameTargets)
          )
            throw new Error(`${locale} search build input identity is invalid`);
          const targets = decimalIds(value.endgameTargets, `${locale} search targets`);
          if (
            value.endgameTargets.some(
              (target) => !isRecord(target) || !Array.isArray(target.occurrences)
            )
          )
            throw new Error(`${locale} search target occurrences are invalid`);
          const occurrenceReferences = value.endgameTargets.reduce(
            (total, target) => total + (target as { occurrences: unknown[] }).occurrences.length,
            0
          );
          const summary = manifest.locales[locale].search;
          if (
            value.documents.length !== summary.documents ||
            targets.length !== summary.endgameTargets ||
            occurrenceReferences !== summary.occurrenceReferences ||
            targets.length !== summary.occurrenceShards
          )
            throw new Error(`${locale} search build input summary mismatch`);
          searchTargets.set(locale, targets);
          const documents = new Map<string, Record<string, unknown>>();
          for (const document of value.documents) {
            if (!isRecord(document) || !isRecord(document.target))
              throw new Error(`${locale} search document has an invalid target`);
            const { kind, id } = document.target;
            if (kind !== 'enemy') continue;
            if (typeof id !== 'string' || document.key !== `enemy:${id}` || documents.has(id))
              throw new Error(`${locale} search has an invalid Enemy target: ${id}`);
            documents.set(id, document);
          }
          enemySearchDocuments.set(locale, documents);
          return;
        }
        const playerMatch = logicalPath.match(
          /^static\/generated\/(zh-CN|en)\/player-equipment\.json$/
        );
        if (playerMatch) {
          const locale = playerMatch[1] as Locale;
          if (!isRecord(value) || value.schemaVersion !== 1 || value.locale !== locale)
            throw new Error(`${locale} player equipment identity is invalid`);
          playerEquipment.set(locale, {
            lightCones: decimalIds(value.lightCones, `${locale} player light cones`),
            relicSets: decimalIds(value.relicSets, `${locale} player relic sets`)
          });
          return;
        }
        const playerLightConeMatch = logicalPath.match(
          /^static\/generated\/(zh-CN|en)\/player-light-cones\/(\d+)\.json$/
        );
        if (playerLightConeMatch) {
          const [, locale, id] = playerLightConeMatch;
          if (!manifest.routes['light-cones'].includes(id))
            throw new Error(`Unexpected player Light Cone details: ${logicalPath}`);
          parsePlayerLightConeDetails(value, locale as Locale, id);
          return;
        }
        const shardMatch = logicalPath.match(/^views\/en\/endgame-occurrences\/(\d+)$/);
        if (shardMatch) {
          const targetId = shardMatch[1];
          if (
            !isRecord(value) ||
            value.schemaVersion !== 4 ||
            value.locale !== 'en' ||
            !isRecord(value.target) ||
            value.target.kind !== 'endgame' ||
            value.target.id !== targetId
          )
            throw new Error(`English Endgame occurrence shard identity mismatch: ${targetId}`);
          if (
            !Array.isArray(value.periods) ||
            value.periods.some(
              (entry) =>
                !isRecord(entry) ||
                !ENDGAME_MODES.includes(entry.mode as EndgameMode) ||
                !isRecord(entry.period) ||
                !Number.isSafeInteger(entry.period.groupId)
            )
          )
            throw new Error(`English Endgame occurrence shard periods are invalid: ${targetId}`);
          englishShards.set(targetId, value as unknown as EndgameOccurrenceShard);
        }
      }
    }
  );

  for (const locale of manifest.generatedLocales) {
    const characters = manifest.routes.characters
      .map((id) => signatureCharacters.get(locale + ':' + id))
      .filter((row) => row !== undefined);
    const cones = manifest.routes['light-cones']
      .map((id) => signatureCones.get(locale + ':' + id))
      .filter((row) => row !== undefined);
    validateSignatures(signatures.index, characters, cones);
    for (const cone of cones) {
      const id = signatures.index.get(cone.id);
      const reference = cone.signatureCharacter;
      if (
        id
          ? reference?.id !== id ||
            reference.name !== signatureCharacters.get(locale + ':' + id)?.name
          : reference !== undefined
      )
        throw new Error('Invalid localized signature ' + locale + ':' + cone.id);
    }
  }
  if (
    !trainingShared ||
    !exactSet(
      trainingCharacters.map((data) => data.avatarId),
      manifest.routes.characters
    ) ||
    !exactSet(
      trainingLightCones.map((data) => data.equipmentId),
      manifest.routes['light-cones']
    ) ||
    !exactSet(
      materials.map((catalog) => catalog.locale),
      manifest.generatedLocales
    ) ||
    !exactSet(
      materialDetails.map((catalog) => catalog.locale),
      manifest.generatedLocales
    )
  )
    throw new Error('Training artifact coverage mismatch');
  validateTrainingBundle(
    { shared: trainingShared, characters: trainingCharacters, lightCones: trainingLightCones },
    materials
  );
  for (const details of materialDetails)
    validateMaterialDetails(
      details,
      materials.find((catalog) => catalog.locale === details.locale)!
    );

  for (const locale of manifest.generatedLocales) {
    const details = enemyDetails.get(locale) ?? [];
    if (
      !exactSet(
        details.map(({ template }) => template.monsterTemplateId),
        manifest.routes.enemies
      )
    )
      throw new Error(`${locale} Enemy detail coverage mismatch`);
    const catalog = enemyCatalogs.get(locale) ?? [];
    assertEnemyConsumerClosure(details, catalog);
    const inputs = catalog.map(({ id, name, variants }) => ({ id, name, variants }));
    const documents = enemySearchDocuments.get(locale);
    if (
      JSON.stringify(enemySearchInputs.get(locale)) !== JSON.stringify(inputs) ||
      documents?.size !== inputs.length
    )
      throw new Error(`${locale} Enemy search inventory differs from catalog`);
    for (const entry of inputs) {
      const doc = documents.get(entry.id);
      if (
        doc?.canonicalName !== gameTextToPlain(entry.name) ||
        JSON.stringify(doc?.officialAliases) !== JSON.stringify(enemySearchAliases(entry))
      ) {
        throw new Error(`${locale} Enemy search labels differ from catalog: ${entry.id}`);
      }
    }
  }

  const routeCountKeys: Record<RouteCategory, keyof DataManifest['counts']> = {
    characters: 'characters',
    'light-cones': 'lightCones',
    relics: 'relics',
    enemies: 'enemies'
  };
  for (const category of ROUTE_CATEGORIES) {
    const routes = routeIds(manifest.routes[category], `manifest ${category} routes`);
    if (routes.length !== manifest.counts[routeCountKeys[category]])
      throw new Error(`Manifest ${category} route count mismatch`);
    for (const locale of manifest.generatedLocales) {
      const catalog = catalogs[locale][category];
      if (!catalog || !exactSet(catalog, routes))
        throw new Error(`${locale} ${category} catalog does not match manifest routes`);
      if (catalog.length !== manifest.locales[locale].counts[routeCountKeys[category]])
        throw new Error(`${locale} ${category} catalog count does not match manifest`);
      const prefix = `views/${locale}/details/${category}/`;
      const actualDetails = Object.keys(manifest.artifacts)
        .filter((logicalPath) => logicalPath.startsWith(prefix) && logicalPath.endsWith('.json'))
        .map((logicalPath) => logicalPath.slice(prefix.length, -'.json'.length));
      if (!exactSet(actualDetails, routes))
        throw new Error(`${locale} ${category} detail inventory does not match manifest routes`);
    }
  }

  for (const comparison of comparisons) {
    const profiles = enhancedProfiles.get(`${comparison.locale}:${comparison.avatarId}`);
    if (!profiles) throw new Error(`[enhancement] Missing Profiles for ${comparison.avatarId}`);
    assertComparisonProfileReferences(comparison, profiles);
  }
  for (const locale of manifest.generatedLocales) {
    if (relicPropertyCounts.get(locale) !== manifest.locales[locale].counts.relicProperties)
      throw new Error(`${locale} relic property count does not match manifest`);
    const datasets = endgame[locale];
    const concreteNames = new Map(
      (enemyDetails.get(locale) ?? []).flatMap((enemy) =>
        enemy.monsters.map(
          (monster) =>
            [`${enemy.template.monsterTemplateId}:${monster.monsterId}`, monster.name] as const
        )
      )
    );
    for (const dataset of Object.values(datasets)) {
      if (dataset)
        assertSummonArtifacts(dataset, ({ monsterTemplateId, monsterId }) =>
          concreteNames.get(`${monsterTemplateId}:${monsterId}`)
        );
    }
    if (ENDGAME_MODES.some((mode) => !datasets[mode]))
      throw new Error(`${locale} Endgame build inputs are incomplete`);
    const labels = gameLabels.get(locale);
    if (!labels) throw new Error(`${locale} GameLabels build input is missing`);
    validateEnemyOccurrenceProjection(
      locale,
      datasets as EndgameDatasetByMode,
      enemyDetails.get(locale) ?? [],
      enemyOccurrences[locale],
      labels.endgameModes
    );
    const inventory = buildGeneratedRouteInventory(
      manifest.routes,
      datasets as EndgameDatasetByMode,
      manifest.enhancementComparisonIds
    );
    if (JSON.stringify(inventory.routePaths) !== JSON.stringify(manifest.routePaths))
      throw new Error(`${locale} generated route inventory does not match manifest.routePaths`);
    const equipment = playerEquipment.get(locale);
    if (
      !equipment ||
      !exactSet(equipment.lightCones, manifest.routes['light-cones']) ||
      !exactSet(equipment.relicSets, manifest.routes.relics)
    )
      throw new Error(`${locale} player equipment inventory does not match manifest routes`);
    const targets = searchTargets.get(locale);
    if (!targets || targets.some((id) => !manifest.routes.enemies.includes(id)))
      throw new Error(`${locale} search target inventory does not resolve to enemy routes`);
  }

  assertEnemyOccurrenceParity(enemyOccurrences['zh-CN'], enemyOccurrences.en);
  if (!exactSet([...englishShards.keys()], searchTargets.get('en') ?? []))
    throw new Error('English Endgame occurrence shard inventory does not match search targets');

  const englishEnemies = new Map(
    (enemyDetails.get('en') ?? []).map((enemy) => [
      enemy.template.monsterTemplateId,
      new Map(enemy.monsters.map(({ monsterId, name }) => [monsterId, name]))
    ])
  );
  const englishPresentation = getEndgamePeriodPresentation(
    'en',
    gameLabels.get('en')!.endgameModes
  );
  for (const [targetId, shard] of englishShards) {
    if (!isRecord(shard.occurrences)) throw new Error(`Invalid English Endgame shard ${targetId}`);
    for (const { occurrence } of Object.values(shard.occurrences)) {
      const name = englishEnemies.get(targetId)?.get(String(occurrence.monsterId));
      if (
        !name ||
        'summonTargets' in occurrence ||
        occurrence.name !== name ||
        String(occurrence.monsterTemplateId) !== targetId ||
        occurrence.enemyHref !== enemyDetailHref(targetId, occurrence.monsterId)
      ) {
        throw new Error(`English Endgame shard ${targetId} does not identify the concrete Monster`);
      }
    }
    for (const { mode, period } of shard.periods) {
      const group = endgame.en[mode]!.groups.find(({ groupId }) => groupId === period.groupId);
      if (!group || period.name !== buildPeriodMetadata(group, englishPresentation).name)
        throw new Error(`English Endgame occurrence shard period name is invalid: ${targetId}`);
      if (
        'status' in period ||
        Boolean(period.schedule) !== Boolean(group.schedule) ||
        period.schedule?.begin !== group.schedule?.begin ||
        period.schedule?.end !== group.schedule?.end
      )
        throw new Error(`English Endgame occurrence shard schedule is invalid: ${targetId}`);
    }
  }

  console.log(
    `[data:validate:build-inputs] source=${manifest.sourceCommit.slice(0, 12)} artifacts=${artifacts.files} bytes=${artifacts.bytes} routes=${manifest.routePaths.length}`
  );
  return { manifest, rawRoot, textMaps, artifacts };
}
import { PLAYER_PROBABILITY_DIGEST, PLAYER_REFERENCE_URLS_ARTIFACT } from '../player-reference.js';
