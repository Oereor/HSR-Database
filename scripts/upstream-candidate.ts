import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assessAssetCoverage, writeCoverageReport } from './assets/coverage.js';
import { validateArchiveImages } from './assets/projection.js';
import { demandFingerprint, readAssetRequirements } from './assets/requirements.js';
import { readAssetArchive } from './assets/source.js';
import { assertPinnedAssetManifest } from './assets/paths.js';
import { localHistoryReader, refreshHomepageBaseline } from './data/homepage-history.js';
import { refreshSignatureInputs } from './data/signature-update.js';
import { signatureFile } from './data/signatures.js';
import { buildEnvironment } from './deployment/asset-env.js';
import { resolveFormalAssetSource } from './deployment/formal-assets.js';
import { resolveFormalDataSource } from './deployment/formal-source.js';
import { cleanCheckoutTree } from './deployment/git.js';
import { LOCK_FILE, type UpstreamLock, type UpstreamPin } from './deployment/lock.js';
import { resolveUpstreamRoot, siteRoot } from './deployment/prepare.js';

export async function selectAssetPin(
  current: UpstreamPin,
  candidate: UpstreamPin,
  check: (pin: UpstreamPin, kind: 'candidate' | 'locked') => Promise<boolean>
): Promise<UpstreamPin> {
  if (await check(candidate, 'candidate')) return candidate;
  if (candidate.commit !== current.commit && (await check(current, 'locked'))) return current;
  throw new Error(
    'No compatible asset snapshot for the candidate game data; see data/audit/asset-coverage-{candidate,locked}.json'
  );
}

export async function withCandidateData<T>(
  candidate: UpstreamLock,
  { env, signatures }: { env: NodeJS.ProcessEnv; signatures: 'refresh' | 'offline' | 'preserve' },
  use: (staged: Awaited<ReturnType<typeof stageCandidateData>>) => Promise<T>
) {
  const upstreamRoot = resolveUpstreamRoot(siteRoot);
  await mkdir(upstreamRoot, { recursive: true });
  const scratch = await mkdtemp(path.join(upstreamRoot, '.upstream-candidate-'));
  try {
    return await use(await stageCandidateData(scratch, candidate, env, signatures));
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  }
}

async function stageCandidateData(
  scratch: string,
  candidate: UpstreamLock,
  env: NodeJS.ProcessEnv,
  signatures: 'refresh' | 'offline' | 'preserve'
) {
  const data = await resolveFormalDataSource(candidate, buildEnvironment(env));
  const dataTree = await cleanCheckoutTree(data.root).catch(() => undefined);
  const baseline = await refreshHomepageBaseline(
    siteRoot,
    candidate.turnBasedGameData,
    env.HSR_DATA_ROOT?.trim() ? localHistoryReader(data.root) : undefined,
    false
  );
  const homepage = 'data/homepage/' + candidate.turnBasedGameData.commit + '.json';
  const baselineContents = JSON.stringify(baseline, null, 2) + '\n';
  await mkdir(path.join(scratch, 'data/homepage'), { recursive: true });
  await writeFile(path.join(scratch, LOCK_FILE), JSON.stringify(candidate));
  await writeFile(path.join(scratch, homepage), baselineContents);
  const signature =
    signatures === 'preserve'
      ? undefined
      : await refreshSignatureInputs(
          candidate.turnBasedGameData,
          data.root,
          signatures === 'refresh'
        );
  const signatureContents = signature?.added.length
    ? JSON.stringify(signature.profile, null, 2) + '\n'
    : await readFile(signatureFile, 'utf8');
  await writeFile(path.join(scratch, 'signatures.json'), signatureContents);
  // Both entrypoints compile Paraglide before staging data. The projection imports its output.
  const { syncData } = await import('./data/sync.js');
  const manifest = await syncData(scratch, data.root);
  const roots = {
    generated: path.join(scratch, 'generated'),
    staticGenerated: path.join(scratch, 'static-generated')
  };
  const demands = await readAssetRequirements(data.root, roots.generated, roots.staticGenerated);
  return {
    scratch,
    data,
    dataTree,
    manifest,
    roots,
    demands,
    signature,
    signatureContents,
    homepage,
    baselineContents,
    official: await readFile(path.join(scratch, 'official-names.json'), 'utf8'),
    aliases: await readFile(path.join(scratch, 'player-aliases.json'), 'utf8')
  };
}

export async function validateCandidateAssets(
  current: UpstreamLock,
  candidate: UpstreamLock,
  staged: Awaited<ReturnType<typeof stageCandidateData>>,
  env: NodeJS.ProcessEnv
) {
  const resolved = new Map<
    string,
    {
      source: Awaited<ReturnType<typeof resolveFormalAssetSource>>;
      coverage: ReturnType<typeof assessAssetCoverage>;
      archiveDigest: string;
    }
  >();
  const pin = await selectAssetPin(current.hsrAssets, candidate.hsrAssets, async (asset, kind) => {
    const source = await resolveFormalAssetSource({ ...candidate, hsrAssets: asset }, env);
    const archive = await readAssetArchive(source.root);
    assertPinnedAssetManifest(source.root);
    const coverage = assessAssetCoverage(staged.demands, archive);
    await writeCoverageReport(
      coverage,
      asset.commit,
      path.join(siteRoot, 'data/audit/asset-coverage-' + kind + '.json')
    );
    await validateArchiveImages(source.root, coverage.covered);
    resolved.set(asset.commit, { source, coverage, archiveDigest: archive.digest });
    return coverage.missing.length === 0;
  });
  return {
    ...resolved.get(pin.commit)!,
    pin,
    demandDigest: demandFingerprint(staged.demands)
  };
}
