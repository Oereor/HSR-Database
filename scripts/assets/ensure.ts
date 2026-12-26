import { lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { writeFileAtomically } from '../deployment/write-file.js';
import { readDataManifest } from '../data/generated-artifacts.js';
import { auditRoot, resolveDataRoot } from '../data/paths.js';
import {
  assessAssetCoverage,
  assertAssetCoverage,
  writeCoverageReport,
  type AssetCoverage
} from './coverage.js';
import {
  assetCachePath,
  assetManifestPath,
  assetManifestRoot,
  assetCoveragePath,
  assetSourceCommit,
  assertAssetRoot,
  assertPinnedAssetManifest,
  generatedAssetRoot,
  resolveAssetRoot
} from './paths.js';
import {
  materializeAssetProjection,
  planAssetProjection,
  projectionVersion,
  validateArchiveImages,
  validateAssetInventory,
  type AssetInventory,
  type AssetProjection
} from './projection.js';
import { AssetRecoveryError, publishGeneratedAssets } from './publish.js';
import { demandFingerprint, readAssetRequirements, type AssetDemand } from './requirements.js';
import { AssetSourceUnavailable, digest, readAssetArchive } from './source.js';

interface AssetCache {
  key: string;
  manifestDigest: string;
  inventory: AssetInventory;
}

const json = (value: unknown) => JSON.stringify(value) + '\n';

async function readCache(projection: AssetProjection, key: string) {
  const cache = JSON.parse(await readFile(assetCachePath, 'utf8')) as AssetCache;
  const actual = digest(await readFile(assetManifestPath));
  const expected = digest(json(projection.manifest));
  if (cache.key !== key || cache.manifestDigest !== expected || actual !== expected)
    throw new Error('Asset source, requirements, recipe or manifest changed');
  return validateAssetInventory(generatedAssetRoot, cache.inventory, projection);
}

export interface CandidateAssetCoverage {
  commit: string;
  archiveDigest: string;
  demandDigest: string;
  dataRevision: string;
  demands: AssetDemand[];
  coverage: AssetCoverage;
}

interface EnsureAssetOptions {
  candidate?: CandidateAssetCoverage;
  env?: NodeJS.ProcessEnv;
  force?: boolean;
  verifyOnly?: boolean;
}

async function prepareAssets(options: EnsureAssetOptions) {
  const env = options.env ?? process.env;
  const strict = env.HSR_DEPLOYMENT_BUILD === '1' || options.verifyOnly;
  const source = async () => {
    const configured = assertAssetRoot(resolveAssetRoot(env.HSR_ASSET_ROOT));
    const root = await realpath(configured);
    const commit = assetSourceCommit(root);
    if (env.HSR_EXPECTED_ASSET_COMMIT && env.HSR_EXPECTED_ASSET_COMMIT !== commit)
      throw new Error(
        `HSR-Assets pin mismatch: expected ${env.HSR_EXPECTED_ASSET_COMMIT}, found ${commit} at ${root}`
      );
    const archive = await readAssetArchive(root);
    if (strict) assertPinnedAssetManifest(root);
    return { root, commit, archive };
  };
  const input = await source().catch((error: unknown) => {
    if (strict || !(error instanceof AssetSourceUnavailable)) throw error;
    console.warn(`[assets] ${error.message}; showing image placeholders`);
  });
  const candidate = options.candidate;
  const reuse =
    candidate &&
    input &&
    candidate.commit === input.commit &&
    candidate.archiveDigest === input.archive.digest &&
    candidate.demandDigest === demandFingerprint(candidate.demands) &&
    (await readDataManifest())?.dataRevision === candidate.dataRevision;
  const demands = reuse
    ? candidate.demands
    : await readAssetRequirements(resolveDataRoot(env.HSR_DATA_ROOT));
  let coverage = reuse ? candidate.coverage : assessAssetCoverage(demands, input?.archive);
  await writeCoverageReport(coverage, input?.commit, assetCoveragePath);
  if (strict) assertAssetCoverage(coverage);
  else if (coverage.missing.length)
    console.warn(
      '[assets] Showing placeholders for missing assets; see data/audit/asset-coverage.json'
    );

  let projection = planAssetProjection(coverage.covered);
  const cacheKey = () =>
    digest(
      JSON.stringify([
        input?.commit,
        input?.archive.digest,
        demandFingerprint(demands),
        projectionVersion
      ])
    );
  let key = cacheKey();
  if (!options.force) {
    const cached = await readCache(projection, key).catch((error: unknown) => {
      if (options.verifyOnly) throw error;
      console.log(`[deploy:cache] assets result=miss reason=${(error as Error).message}`);
    });
    if (cached) {
      if (input && strict) await validateArchiveImages(input.root, coverage.covered);
      console.log(
        '[deploy:cache] assets result=hit reason=source-requirements-and-inventory-match'
      );
      return { summary: cached };
    }
  }

  const stageRoot = await mkdtemp(path.join(auditRoot, '.generated-assets-stage-'));
  const stage = path.join(stageRoot, 'files');
  let recoverable = true;
  try {
    await mkdir(stage);
    await mkdir(assetManifestRoot, { recursive: true });
    const marker = await readFile(path.join(generatedAssetRoot, '.gitkeep')).catch(
      (error: unknown) => {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    );
    if (marker) await writeFile(path.join(stage, '.gitkeep'), marker);
    const inventory = await materializeAssetProjection(
      stage,
      input?.root,
      coverage.covered,
      projection
    ).catch(async (error: unknown): Promise<AssetInventory> => {
      if (strict || !(error instanceof AssetSourceUnavailable)) throw error;
      console.warn(`[assets] ${error.message}; showing image placeholders`);
      coverage = assessAssetCoverage(demands);
      await writeCoverageReport(coverage);
      projection = planAssetProjection(coverage.covered);
      key = digest(JSON.stringify([null, null, demandFingerprint(demands), projectionVersion]));
      await rm(stage, { recursive: true, force: true });
      await mkdir(stage);
      if (marker) await writeFile(path.join(stage, '.gitkeep'), marker);
      return {};
    });
    const summary = await validateAssetInventory(stage, inventory, projection);
    const manifestContents = json(projection.manifest);
    await publishGeneratedAssets(stage, () =>
      writeFileAtomically(assetManifestPath, manifestContents)
    );
    await writeFileAtomically(
      assetCachePath,
      json({ key, manifestDigest: digest(manifestContents), inventory } satisfies AssetCache)
    );
    const uniqueSources = new Set(coverage.covered.map(({ image }) => image.path)).size;
    const copies = projection.output.filter((entry) => entry.recipe === 'copy').length;
    console.log(
      `[assets:generation] files=${summary.files} bytes=${summary.bytes} sources=${uniqueSources} copies=${copies} transforms=${summary.files - copies} sharedReferences=${coverage.covered.length - summary.files}`
    );
    return { summary };
  } catch (error) {
    recoverable = !(error instanceof AssetRecoveryError);
    throw error;
  } finally {
    if (recoverable)
      await rm(stageRoot, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  }
}

export async function ensureAssets(options: EnsureAssetOptions = {}) {
  await mkdir(auditRoot, { recursive: true });
  const lock = path.join(auditRoot, 'assets.lock');
  try {
    await writeFile(lock, `${process.pid}\n`, { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    throw new Error(`Asset generation is locked; check the writer PID in ${lock}`, {
      cause: error
    });
  }
  try {
    const output = await lstat(generatedAssetRoot).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    });
    if (output && !output.isDirectory())
      throw new Error(`Invalid generated asset root: ${generatedAssetRoot}`);
    return await prepareAssets(options);
  } finally {
    await rm(lock, { force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename))
  await ensureAssets();
