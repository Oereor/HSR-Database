import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteRoot } from '../data/paths.js';
import { readUpstreamLock, type UpstreamLock } from './lock.js';
import { resolveFormalDataSource } from './formal-source.js';
import { resolveFormalAssetSource } from './formal-assets.js';
import { buildEnvironment } from './asset-env.js';
import { runPnpm } from './run-pnpm.js';

interface PrebuildDependencies {
  env?: NodeJS.ProcessEnv;
  readLock?: () => Promise<UpstreamLock>;
  prepareAssets?: typeof resolveFormalAssetSource;
  run?: typeof runPnpm;
}

export async function runPrebuild(dependencies: PrebuildDependencies = {}): Promise<void> {
  const env = dependencies.env ?? process.env;
  const lock = await (dependencies.readLock ?? (() => readUpstreamLock(siteRoot)))();
  const safeEnv = buildEnvironment(env);
  const source = await resolveFormalDataSource(lock, safeEnv);
  const assets = await (dependencies.prepareAssets ?? resolveFormalAssetSource)(lock, env);
  const childEnv = {
    ...safeEnv,
    HSR_DEPLOYMENT_BUILD: '1',
    HSR_DATA_ROOT: source.root,
    HSR_EXPECTED_DATA_COMMIT: source.commit,
    HSR_ASSET_ROOT: assets.root,
    HSR_EXPECTED_ASSET_COMMIT: assets.commit
  };
  const run = dependencies.run ?? runPnpm;
  console.log(`[prebuild] HSR_DATA_ROOT=${source.root}; commit=${source.commit}`);
  for (const command of [
    'messages:compile',
    'data:ensure',
    'assets:ensure',
    'relic-score:v2:benchmarks:validate'
  ])
    await run([command], childEnv);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runPrebuild().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
