import {
  enhancementComparisonArtifact,
  enhancementComparisonPath
} from '../../src/lib/domain/enhancement-comparison.js';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DataManifest, GeneratedArtifactMetadata } from '../../src/lib/domain/types.js';
import { ENEMY_OCCURRENCE_SCHEMA_VERSION } from '../../src/lib/domain/enemy-occurrences.js';
import { DATA_MANIFEST_SCHEMA_VERSION } from '../../src/lib/domain/data-manifest.js';
import { TEAM_RECOMMENDATIONS_ARTIFACT } from '../../src/lib/domain/team-recommendation.js';
import { generatedRoot, staticGeneratedRoot } from './paths.js';
import { PLAYER_REFERENCE_URLS_ARTIFACT } from './player-reference.js';
import { readCacheJson, type ManifestReadFailure } from '../deployment/cache-diagnostics.js';

export interface GeneratedArtifactValidationSummary {
  files: number;
  bytes: number;
}

export interface GeneratedArtifactValidationOptions {
  onArtifact?: (
    logicalPath: string,
    value: unknown,
    metadata: GeneratedArtifactMetadata
  ) => void | Promise<void>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function assertDataManifest(value: unknown): asserts value is DataManifest {
  if (!isRecord(value) || value.schemaVersion !== DATA_MANIFEST_SCHEMA_VERSION)
    throw new Error('Unsupported generated data manifest schema');
  if (
    typeof value.sourceCommit !== 'string' ||
    !isRecord(value.signatureInput) ||
    value.signatureInput.schemaVersion !== 1 ||
    !Number.isSafeInteger(value.signatureInput.bytes) ||
    Number(value.signatureInput.bytes) <= 0 ||
    typeof value.signatureInput.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.signatureInput.sha256) ||
    !isRecord(value.ratingV2PolicyInput) ||
    value.ratingV2PolicyInput.schemaVersion !== 2 ||
    !Number.isSafeInteger(value.ratingV2PolicyInput.bytes) ||
    Number(value.ratingV2PolicyInput.bytes) <= 0 ||
    typeof value.ratingV2PolicyInput.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.ratingV2PolicyInput.sha256) ||
    !isRecord(value.ratingV2BenchmarkInput) ||
    value.ratingV2BenchmarkInput.schemaVersion !== 4 ||
    !Number.isSafeInteger(value.ratingV2BenchmarkInput.bytes) ||
    Number(value.ratingV2BenchmarkInput.bytes) <= 0 ||
    typeof value.ratingV2BenchmarkInput.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.ratingV2BenchmarkInput.sha256) ||
    typeof value.ratingV2BenchmarkInput.auditSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.ratingV2BenchmarkInput.auditSha256) ||
    typeof value.playerProbabilityDigest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.playerProbabilityDigest) ||
    value.publicLocale !== 'zh-CN' ||
    JSON.stringify(value.generatedLocales) !== '["zh-CN","en"]' ||
    JSON.stringify(value.publicLocales) !== '["zh-CN","en"]' ||
    !Array.isArray(value.routePaths) ||
    value.routePaths.some((route) => typeof route !== 'string' || !route.startsWith('/')) ||
    new Set(value.routePaths).size !== value.routePaths.length ||
    !isRecord(value.locales) ||
    typeof value.dataRevision !== 'string' ||
    !isRecord(value.artifacts) ||
    !isRecord(value.counts) ||
    !isRecord(value.routes) ||
    !Array.isArray(value.routes.characters) ||
    !Array.isArray(value.routes.enemies) ||
    !Array.isArray(value.enhancementComparisonIds) ||
    value.enhancementComparisonIds.some((id) => typeof id !== 'string' || !/^\d+$/.test(id)) ||
    new Set(value.enhancementComparisonIds).size !== value.enhancementComparisonIds.length ||
    !isRecord(value.endgame)
  )
    throw new Error('Generated data manifest is incomplete');
  const characterIds = new Set(value.routes.characters);
  if (value.enhancementComparisonIds.some((id) => !characterIds.has(id)))
    throw new Error('Generated data manifest references an unknown enhanced character');
  const comparisonRoutes = value.routePaths.filter((route) =>
    /^\/characters\/\d+\/enhancement-comparison$/.test(route)
  );
  if (
    comparisonRoutes.length !== value.enhancementComparisonIds.length ||
    value.enhancementComparisonIds.some(
      (id) => !comparisonRoutes.includes(enhancementComparisonPath(id))
    )
  )
    throw new Error('Generated data manifest enhancement comparison routes are incomplete');
  for (const [locale, textMapCode] of [
    ['zh-CN', 'CHS'],
    ['en', 'EN']
  ] as const) {
    const entry = value.locales[locale];
    if (
      !isRecord(entry) ||
      entry.textMapCode !== textMapCode ||
      typeof entry.textMapDigest !== 'string' ||
      !isRecord(entry.counts) ||
      !isRecord(entry.endgame) ||
      !isRecord(entry.search) ||
      !isRecord(entry.enemyOccurrences) ||
      !isRecord(entry.localization) ||
      !isRecord(entry.artifacts)
    )
      throw new Error(`Generated data manifest locale is incomplete: ${locale}`);
    const prefix = `views/${locale}/enemy-occurrences/`;
    const inventory = Object.entries(entry.enemyOccurrences);
    if (
      Object.keys(value.artifacts).filter((key) => key.startsWith(prefix)).length !==
      inventory.length
    )
      throw new Error(`Enemy occurrence inventory mismatch: ${locale}`);
    for (const [templateId, ids] of inventory) {
      const artifact = value.artifacts[prefix + templateId];
      if (
        !value.routes.enemies.includes(templateId) ||
        !Array.isArray(ids) ||
        !ids.length ||
        ids.some((id) => typeof id !== 'string' || !/^\d+$/.test(id)) ||
        new Set(ids).size !== ids.length ||
        !isRecord(artifact) ||
        artifact.locale !== locale ||
        artifact.schemaVersion !== ENEMY_OCCURRENCE_SCHEMA_VERSION
      )
        throw new Error(`Invalid enemy occurrence inventory: ${locale}/${templateId}`);
    }
    const health = entry.localization;
    if (
      !isRecord(health.statuses) ||
      !isRecord(health.requirements) ||
      !isRecord(health.visibility) ||
      !isRecord(health.fallbackUse) ||
      !isRecord(health.routeReachability) ||
      health.unclassified !== 0 ||
      health.invalidProgramStateErrors !== 0
    )
      throw new Error(`Generated data manifest localization health is invalid: ${locale}`);
    for (const requiredPath of [
      ...value.enhancementComparisonIds.map((id) => enhancementComparisonArtifact(locale, id)),
      'static/generated/training/shared.json',
      `static/generated/${locale}/materials.json`,
      `static/generated/${locale}/material-details.json`,
      ...['characters', 'light-cones'].flatMap((category) =>
        (value.routes as Record<string, string[]>)[category].map(
          (id) => `static/generated/training/${category}/${id}.json`
        )
      ),
      'runtime/player.json',
      PLAYER_REFERENCE_URLS_ARTIFACT,
      TEAM_RECOMMENDATIONS_ARTIFACT,
      'runtime/relic-score-recommendations.json',
      'runtime/relic-rating-v2.json',
      `views/${locale}/catalogs/characters.json`,
      `views/${locale}/catalogs/light-cones.json`,
      `views/${locale}/catalogs/relics.json`,
      `views/${locale}/catalogs/enemies.json`,
      `views/${locale}/catalogs/game-labels.json`,
      `views/${locale}/homepage.json`,
      `views/${locale}/search-inputs.json`,
      `static/generated/${locale}/search.json`,
      `static/generated/${locale}/player-equipment.json`,
      ...(value.routes as Record<string, string[]>)['light-cones'].map(
        (id) => `static/generated/${locale}/player-light-cones/${id}.json`
      )
    ])
      if (!(requiredPath in value.artifacts))
        throw new Error(`Generated data manifest is missing ${requiredPath}`);
  }
  const englishShardCount = Object.keys(value.artifacts).filter((logicalPath) =>
    logicalPath.startsWith('views/en/endgame-occurrences/')
  ).length;
  const englishSearch = (value.locales.en as Record<string, unknown>).search as Record<
    string,
    unknown
  >;
  if (englishShardCount === 0 || englishShardCount !== Number(englishSearch.occurrenceShards))
    throw new Error('Generated data manifest English occurrence shards are incomplete');
}

export type DataManifestFailure = ManifestReadFailure | 'manifest-schema-invalid';

export async function readDataManifest(
  root = generatedRoot,
  onFailure?: (reason: DataManifestFailure) => void
): Promise<DataManifest> {
  const value = await readCacheJson(path.join(root, 'manifest.json'), onFailure);
  try {
    assertDataManifest(value);
  } catch (error) {
    onFailure?.('manifest-schema-invalid');
    throw error;
  }
  return value;
}

export function artifactPath(
  logicalPath: string,
  roots = { generated: generatedRoot, staticGenerated: staticGeneratedRoot }
): string {
  if (logicalPath.startsWith('static/generated/'))
    return path.join(roots.staticGenerated, logicalPath.slice('static/generated/'.length));
  return path.join(roots.generated, logicalPath);
}

function assertArtifactMetadata(
  logicalPath: string,
  value: unknown
): asserts value is GeneratedArtifactMetadata {
  if (
    !isRecord(value) ||
    !Number.isSafeInteger(value.bytes) ||
    Number(value.bytes) < 0 ||
    typeof value.sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(value.sha256) ||
    (value.locale !== undefined && value.locale !== 'zh-CN' && value.locale !== 'en') ||
    (value.schemaVersion !== undefined && !Number.isSafeInteger(value.schemaVersion))
  )
    throw new Error(`Invalid generated artifact metadata: ${logicalPath}`);
}

async function artifactFiles(root: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const result: string[] = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory())
      result.push(...(await artifactFiles(path.join(root, entry.name), relative)));
    else if (entry.isFile()) result.push(relative);
  }
  return result;
}

export async function validateGeneratedArtifacts(
  manifest: DataManifest,
  roots = { generated: generatedRoot, staticGenerated: staticGeneratedRoot },
  options: GeneratedArtifactValidationOptions = {}
): Promise<GeneratedArtifactValidationSummary> {
  const listed = Object.keys(manifest.artifacts).sort();
  let bytes = 0;
  for (const logicalPath of listed) {
    const metadata = manifest.artifacts[logicalPath];
    assertArtifactMetadata(logicalPath, metadata);
    const serialized = await readFile(artifactPath(logicalPath, roots));
    if (
      serialized.byteLength !== metadata.bytes ||
      createHash('sha256').update(serialized).digest('hex') !== metadata.sha256
    )
      throw new Error(`Generated artifact digest mismatch: ${logicalPath}`);
    const value: unknown = JSON.parse(serialized.toString('utf8'));
    if (
      metadata.schemaVersion !== undefined &&
      (!isRecord(value) || value.schemaVersion !== metadata.schemaVersion)
    )
      throw new Error(`Generated artifact schema mismatch: ${logicalPath}`);
    bytes += serialized.byteLength;
    await options.onArtifact?.(logicalPath, value, metadata);
  }
  const actual = [
    ...(await artifactFiles(roots.generated))
      .filter((relative) => relative !== 'manifest.json')
      .map((relative) => relative.replaceAll('\\', '/')),
    ...(await artifactFiles(roots.staticGenerated)).map(
      (relative) => `static/generated/${relative.replaceAll('\\', '/')}`
    )
  ].sort();
  if (JSON.stringify(actual) !== JSON.stringify(listed))
    throw new Error('Generated artifact manifest does not match the published JSON tree');
  return { files: listed.length, bytes };
}

export function computeDataRevision(
  manifest: Pick<DataManifest, 'sourceCommit' | 'generatedLocales' | 'locales' | 'artifacts'>
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        sourceCommit: manifest.sourceCommit,
        textMapDigests: Object.fromEntries(
          manifest.generatedLocales.map((locale) => [
            locale,
            manifest.locales[locale].textMapDigest
          ])
        ),
        artifacts: manifest.artifacts
      })
    )
    .digest('hex');
}

export async function refreshArtifactMetadata(
  manifest: DataManifest,
  logicalPath: string,
  roots = { generated: generatedRoot, staticGenerated: staticGeneratedRoot }
): Promise<DataManifest> {
  const file = artifactPath(logicalPath, roots);
  const serialized = await readFile(file);
  const value: unknown = JSON.parse(serialized.toString('utf8'));
  const schemaVersion =
    isRecord(value) && Number.isSafeInteger(value.schemaVersion)
      ? Number(value.schemaVersion)
      : undefined;
  const artifacts = {
    ...manifest.artifacts,
    [logicalPath]: {
      bytes: serialized.byteLength,
      sha256: createHash('sha256').update(serialized).digest('hex'),
      locale: logicalPath.includes('/en/') ? ('en' as const) : ('zh-CN' as const),
      ...(schemaVersion !== undefined ? { schemaVersion } : {})
    }
  };
  const dataRevision = computeDataRevision({ ...manifest, artifacts });
  const locale = artifacts[logicalPath].locale;
  const locales = locale
    ? {
        ...manifest.locales,
        [locale]: {
          ...manifest.locales[locale],
          artifacts: {
            files: Object.values(artifacts).filter((entry) => entry.locale === locale).length,
            bytes: Object.values(artifacts)
              .filter((entry) => entry.locale === locale)
              .reduce((sum, entry) => sum + entry.bytes, 0)
          }
        }
      }
    : manifest.locales;
  const next = { ...manifest, locales, artifacts, dataRevision };
  await writeFile(path.join(roots.generated, 'manifest.json'), `${JSON.stringify(next)}\n`, 'utf8');
  return next;
}
