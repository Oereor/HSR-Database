import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DataManifest } from '../../src/lib/domain/types.js';
import { loadDeploymentLock, siteRoot } from './prepare.js';
import { resolveFormalDataSource } from './formal-source.js';
import { resolveFormalAssetSource } from './formal-assets.js';
import { buildEnvironment } from './asset-env.js';
import { runPnpm } from './run-pnpm.js';
import { logFileSummary, withProcessTelemetry } from './telemetry.js';
import {
  verifyBuildAssetClosure,
  verifyBuildSmoke,
  verifyEnemyOccurrenceOutputs
} from './verify-build.js';
import { verifyBuildPageRoutes } from './verify-routes.js';

export type BuildProfile = 'preview' | 'production' | 'development' | 'ci';

interface StageTiming {
  label: string;
  seconds: number;
  failed: boolean;
}

const TIMING_ORDER = [
  'lock',
  'messages-compile',
  'prepare-turnbased',
  'prepare-hsr-assets',
  'data-ensure',
  'relic-score-benchmarks-validate',
  'data-validate-full',
  'data-validate-build-inputs',
  'assets-ensure',
  'search-names-check',
  'check',
  'lint',
  'test',
  'vite-build',
  'output-smoke',
  'deploy-verify',
  'route-verify'
] as const;

function requestedProfile(args: string[]): BuildProfile | undefined {
  const values = args.flatMap((argument, index) => {
    if (argument.startsWith('--profile=')) return [argument.slice('--profile='.length)];
    if (argument === '--profile') return [args[index + 1] ?? ''];
    return [];
  });
  const unknown = args.filter(
    (argument, index) =>
      argument !== '--' &&
      argument !== '--profile' &&
      args[index - 1] !== '--profile' &&
      !argument.startsWith('--profile=')
  );
  if (unknown.length || values.length > 1)
    throw new Error(`deploy:build 参数无效：${unknown.join(', ') || args.join(' ')}`);
  if (!values.length) return undefined;
  const value = values[0];
  if (value === 'preview' || value === 'production' || value === 'development' || value === 'ci')
    return value;
  throw new Error(`未知 build profile：${value || '(empty)'}`);
}

function resolveBuildProfile(
  environment: NodeJS.ProcessEnv,
  explicit?: BuildProfile
): BuildProfile {
  if (explicit) return explicit;
  const vercelEnv = environment.VERCEL_ENV?.trim();
  if (!vercelEnv) return 'production';
  if (vercelEnv === 'production') return 'production';
  if (vercelEnv === 'preview' || vercelEnv === 'development') return 'preview';
  throw new Error(`无法从 VERCEL_ENV=${vercelEnv} 解析 build profile`);
}

function namedError(label: string, error: unknown): Error {
  return new Error(`[deploy] ${label} failed: ${(error as Error).message}`, { cause: error });
}

function throwCollected(errors: Error[], message: string): void {
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, message);
}

function deploymentBuildVersion(env: NodeJS.ProcessEnv): string {
  for (const candidate of [env.VERCEL_GIT_COMMIT_SHA, env.GITHUB_SHA])
    if (candidate && /^[0-9a-f]{40}$/i.test(candidate)) return candidate.toLowerCase();
  return execFileSync(
    'git',
    ['-c', `safe.directory=${siteRoot.replaceAll('\\', '/')}`, 'rev-parse', 'HEAD'],
    { cwd: siteRoot, encoding: 'utf8', windowsHide: true, env: buildEnvironment(env) }
  ).trim();
}

export async function runDeploymentBuild(explicitProfile?: BuildProfile): Promise<void> {
  const overallStarted = performance.now();
  const timings: StageTiming[] = [];
  const profile = resolveBuildProfile(process.env, explicitProfile);
  const fullIntegrity = profile === 'production' || profile === 'ci';
  const repositoryChecks = profile === 'development' || profile === 'ci';

  console.log(`[deploy] profile=${profile}`);
  console.log(`[deploy] VERCEL_ENV=${process.env.VERCEL_ENV?.trim() || 'unavailable'}`);

  const timed = async <T>(label: string, operation: () => Promise<T>): Promise<T> => {
    const started = performance.now();
    let failed = false;
    try {
      return await operation();
    } catch (error) {
      failed = true;
      throw error;
    } finally {
      const seconds = (performance.now() - started) / 1000;
      timings.push({ label, seconds, failed });
      console.log(
        `[deploy:stage] ${label} wall=${seconds.toFixed(3)}s status=${failed ? 'failed' : 'passed'}`
      );
    }
  };

  try {
    const lock = await timed('lock', loadDeploymentLock);
    const initialEnv = {
      ...buildEnvironment(),
      HSR_DEPLOYMENT_BUILD: '1',
      HSR_BUILD_VERSION: deploymentBuildVersion(process.env),
      HSR_EXPECTED_DATA_COMMIT: lock.turnBasedGameData.commit,
      HSR_EXPECTED_ASSET_COMMIT: lock.hsrAssets.commit
    };
    const settle = <T>(label: string, promise: Promise<T>) =>
      promise.then(
        (value) => ({ value }),
        (error) => ({ error: namedError(label, error) })
      );
    const messages = settle(
      'messages-compile',
      timed('messages-compile', () => runPnpm(['messages:compile'], initialEnv))
    );
    const turnBasedPreparation = settle(
      'prepare-turnbased',
      timed('prepare-turnbased', () => resolveFormalDataSource(lock, initialEnv))
    );
    const assetPreparation = settle(
      'prepare-hsr-assets',
      timed('prepare-hsr-assets', () => resolveFormalAssetSource(lock))
    );

    const earlyErrors: Error[] = [];
    const messagesResult = await messages;
    if ('error' in messagesResult) earlyErrors.push(messagesResult.error);
    const turnBasedResult = await turnBasedPreparation;
    if ('error' in turnBasedResult) earlyErrors.push(turnBasedResult.error);
    const assetResult = await assetPreparation;
    if ('error' in assetResult) earlyErrors.push(assetResult.error);
    throwCollected(earlyErrors, 'Deployment prerequisites failed');
    if (!('value' in turnBasedResult)) throw turnBasedResult.error;
    if (!('value' in assetResult)) throw assetResult.error;

    const env = {
      ...initialEnv,
      HSR_DATA_ROOT: turnBasedResult.value.root,
      HSR_ASSET_ROOT: assetResult.value.root
    };
    console.log(`[data] HSR_DATA_ROOT=${env.HSR_DATA_ROOT}`);
    await timed('data-ensure', () => runPnpm(['data:ensure'], env));
    await timed('relic-score-benchmarks-validate', () =>
      runPnpm(['relic-score:v2:benchmarks:validate'], env)
    );
    const manifest = JSON.parse(
      await readFile(path.join(siteRoot, 'src/lib/generated/manifest.json'), 'utf8')
    ) as DataManifest;
    if (profile === 'ci')
      await timed('data-validate-full', () => runPnpm(['data:validate:full'], env));
    else if (profile === 'production')
      await timed('data-validate-build-inputs', () => runPnpm(['data:validate:build-inputs'], env));

    console.log(`[assets] HSR_ASSET_ROOT=${env.HSR_ASSET_ROOT}`);
    console.log(
      `[deploy:cache] hsr-assets-checkout result=${assetResult.value.result} reason=pinned-source`
    );
    const { ensureAssets } = await import('../assets/ensure.js');
    const assets = await timed('assets-ensure', () =>
      withProcessTelemetry('assets', () => ensureAssets({ env }))
    );
    logFileSummary('assets-output', assets.summary);

    if (repositoryChecks) {
      await timed('search-names-check', () => runPnpm(['data:search-names:check'], env));
      await timed('check', () => runPnpm(['check'], env));
      await timed('lint', () => runPnpm(['lint'], env));
      await timed('test', () => runPnpm(['test'], env));
    }

    await timed('vite-build', () => runPnpm(['exec', 'vite', 'build'], env));
    const { localizedHref } = await import('../../src/lib/i18n/routing.js');
    const rootPagePaths = manifest.publicLocales.map((locale) => localizedHref('/', locale));
    await timed('output-smoke', async () => {
      await verifyBuildSmoke(rootPagePaths);
      await verifyEnemyOccurrenceOutputs(manifest);
    });
    const summary = await timed('deploy-verify', () => verifyBuildAssetClosure());
    logFileSummary('build-output', summary);
    if (fullIntegrity) {
      await timed('route-verify', () =>
        verifyBuildPageRoutes(
          manifest.publicLocales.flatMap((locale) =>
            manifest.routePaths.map((route) => localizedHref(route, locale))
          )
        )
      );
    }
  } finally {
    const byLabel = new Map(timings.map((timing) => [timing.label, timing]));
    console.log('[deploy:stage] summary');
    for (const label of TIMING_ORDER) {
      const timing = byLabel.get(label);
      if (timing)
        console.log(
          `  ${label.padEnd(28)} ${timing.seconds.toFixed(3)}s ${timing.failed ? 'failed' : 'passed'}`
        );
    }
    console.log(
      `  ${'total'.padEnd(28)} ${((performance.now() - overallStarted) / 1000).toFixed(3)}s`
    );
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  await runDeploymentBuild(requestedProfile(process.argv.slice(2)));
}
