import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { CandidateAssetCoverage } from '../assets/ensure.js';
import type { DataManifest } from '../../src/lib/domain/types.js';
import { buildEnvironment } from './asset-env.js';
import { resolveFormalAssetSource } from './formal-assets.js';
import { resolveFormalDataSource } from './formal-source.js';
import type { UpstreamLock } from './lock.js';
import { loadDeploymentLock, siteRoot } from './prepare.js';
import { runPnpm } from './run-pnpm.js';
import { logFileSummary, withProcessTelemetry } from './telemetry.js';

type Stage = <T>(label: string, operation: () => Promise<T>) => Promise<T>;

export interface FormalPreparationOptions {
  env?: NodeJS.ProcessEnv;
  readLock?: () => Promise<UpstreamLock>;
  prepareAssets?: typeof resolveFormalAssetSource;
  run?: typeof runPnpm;
  stage?: Stage;
  parallelPrerequisites?: boolean;
  messagesPrepared?: boolean;
  forceData?: boolean;
  candidateAssets?: CandidateAssetCoverage;
  dataValidation?: 'data:validate:full' | 'data:validate:build-inputs';
}

export async function prepareFormalBuild(options: FormalPreparationOptions = {}) {
  const env = options.env ?? process.env;
  const stage: Stage = options.stage ?? ((_, operation) => operation());
  const run = options.run ?? runPnpm;
  const lock = await stage('lock', options.readLock ?? loadDeploymentLock);
  const initialEnv = {
    ...buildEnvironment(env),
    HSR_DEPLOYMENT_BUILD: '1',
    HSR_EXPECTED_DATA_COMMIT: lock.turnBasedGameData.commit,
    HSR_EXPECTED_ASSET_COMMIT: lock.hsrAssets.commit
  };
  const prepareData = () =>
    stage('prepare-turnbased', () => resolveFormalDataSource(lock, initialEnv));
  const prepareAssets = () =>
    stage('prepare-hsr-assets', () =>
      (options.prepareAssets ?? resolveFormalAssetSource)(lock, env)
    );
  const compile = (childEnv: NodeJS.ProcessEnv) =>
    options.messagesPrepared
      ? Promise.resolve()
      : stage('messages-compile', () => run(['messages:compile'], childEnv));
  const [data, asset] = options.parallelPrerequisites
    ? await Promise.all([prepareData(), prepareAssets(), compile(initialEnv)])
    : [await prepareData(), await prepareAssets()];
  const childEnv = {
    ...initialEnv,
    HSR_DATA_ROOT: data.root,
    HSR_ASSET_ROOT: asset.root
  };
  console.log(`[data] HSR_DATA_ROOT=${data.root}`);
  console.log(`[assets] HSR_ASSET_ROOT=${asset.root}`);
  console.log(`[deploy:cache] hsr-assets-checkout result=${asset.result} reason=pinned-source`);
  if (!options.parallelPrerequisites) await compile(childEnv);
  await stage('data-ensure', () =>
    run(options.forceData ? ['data:ensure', '--force'] : ['data:ensure'], childEnv)
  );
  await stage('relic-score-benchmarks-validate', () =>
    run(['relic-score:v2:benchmarks:validate'], childEnv)
  );
  const dataValidation = options.dataValidation;
  if (dataValidation)
    await stage(dataValidation.replaceAll(':', '-'), () => run([dataValidation], childEnv));
  if (options.run) {
    await stage('assets-ensure', () => run(['assets:ensure'], childEnv));
  } else {
    const { ensureAssets } = await import('../assets/ensure.js');
    const assets = await stage('assets-ensure', () =>
      withProcessTelemetry('assets', () =>
        ensureAssets({ env: childEnv, candidate: options.candidateAssets })
      )
    );
    logFileSummary('assets-output', assets.summary);
  }
  return { env: childEnv };
}

export async function readBuildManifest(): Promise<DataManifest> {
  return JSON.parse(await readFile(path.join(siteRoot, 'src/lib/generated/manifest.json'), 'utf8'));
}
