import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { assessAssetCoverage, writeCoverageReport } from './assets/coverage.js';
import { validateArchiveImages } from './assets/projection.js';
import { readAssetRequirements } from './assets/requirements.js';
import { readAssetArchive } from './assets/source.js';
import { assertPinnedAssetManifest } from './assets/paths.js';
import { deriveCharacterNames } from './data/character-names.js';
import { refreshHomepageBaseline } from './data/homepage-history.js';
import { playerAliasesPath, syncPlayerAliasSkeleton } from './data/player-aliases.js';
import { serializeCharacterNames } from './data/search-names.js';
import { buildEnvironment } from './deployment/asset-env.js';
import { resolveFormalAssetSource } from './deployment/formal-assets.js';
import { resolveFormalDataSource } from './deployment/formal-source.js';
import { LOCK_FILE, type UpstreamLock, type UpstreamPin } from './deployment/lock.js';
import { resolveUpstreamRoot, siteRoot } from './deployment/prepare.js';
import { runPnpm } from './deployment/run-pnpm.js';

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

export async function evaluateUpstreamCandidate(
  root: string,
  current: UpstreamLock,
  candidate: UpstreamLock,
  env = process.env
) {
  if (path.resolve(root) !== siteRoot)
    throw new Error('Run candidate validation from HSR-Database');
  const safe = buildEnvironment(env);
  const upstreamRoot = resolveUpstreamRoot(root);
  await mkdir(upstreamRoot, { recursive: true });
  const scratch = await mkdtemp(path.join(upstreamRoot, '.upstream-candidate-'));
  try {
    // The staged lock and homepage snapshot feed the normal homepage verifier.
    const baseline = await refreshHomepageBaseline(
      root,
      candidate.turnBasedGameData,
      undefined,
      false
    );
    const homepage = `data/homepage/${candidate.turnBasedGameData.commit}.json`;
    const baselineContents = JSON.stringify(baseline, null, 2) + '\n';
    await mkdir(path.join(scratch, 'data/homepage'), { recursive: true });
    await writeFile(path.join(scratch, LOCK_FILE), JSON.stringify(candidate));
    await writeFile(path.join(scratch, homepage), baselineContents);
    const data = await resolveFormalDataSource(candidate, safe);
    const official = path.join(scratch, 'official-names.json');
    const aliases = path.join(scratch, 'player-aliases.json');
    const { snapshot } = await deriveCharacterNames(data.root, data.commit);
    await writeFile(official, serializeCharacterNames(snapshot));
    await copyFile(playerAliasesPath, aliases);
    await syncPlayerAliasSkeleton({ official, aliases });
    await runPnpm(
      ['exec', 'tsx', 'scripts/data/sync.ts', '--candidate', path.relative(root, scratch)],
      {
        ...safe,
        HSR_DATA_ROOT: data.root,
        HSR_EXPECTED_DATA_COMMIT: data.commit,
        HSR_DEPLOYMENT_BUILD: '1'
      }
    );
    const demands = await readAssetRequirements(
      data.root,
      path.join(scratch, 'generated'),
      path.join(scratch, 'static-generated')
    );
    const hsrAssets = await selectAssetPin(
      current.hsrAssets,
      candidate.hsrAssets,
      async (pin, kind) => {
        const checkout = await resolveFormalAssetSource({ ...candidate, hsrAssets: pin }, env);
        const archive = await readAssetArchive(checkout.root);
        assertPinnedAssetManifest(checkout.root);
        const coverage = assessAssetCoverage(demands, archive);
        await writeCoverageReport(
          coverage,
          pin.commit,
          path.join(root, `data/audit/asset-coverage-${kind}.json`)
        );
        await validateArchiveImages(checkout.root, coverage.covered);
        return coverage.missing.length === 0;
      }
    );
    return { hsrAssets, homepage, baselineContents };
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  }
}
