import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { siteRoot } from './prepare.js';
import { prepareFormalBuild, readBuildManifest } from './formal-preparation.js';
import { checkRepository } from './check.js';
import { buildEnvironment } from './asset-env.js';
import { runPnpm } from './run-pnpm.js';
import { logFileSummary } from './telemetry.js';
import {
  verifyBuildAssetClosure,
  verifyBuildSmoke,
  verifyEnemyOccurrenceOutputs
} from './verify-build.js';
import { verifyBuildPageRoutes } from './verify-routes.js';
import { cloudflareTarget, prepareCloudflareStatic } from './cloudflare-static.js';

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
  'route-verify',
  'cloudflare-static',
  'cloudflare-player-data'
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
  const cloudflare = cloudflareTarget(process.env.HSR_CLOUDFLARE_TARGET);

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
    const { env } = await prepareFormalBuild({
      env: {
        ...process.env,
        HSR_BUILD_VERSION: deploymentBuildVersion(process.env),
        ...(cloudflare
          ? { VITE_HSR_CLOUDFLARE: '1', PUBLIC_SITE_URL: 'https://hsrarchive.cc' }
          : {})
      },
      stage: timed,
      parallelPrerequisites: true,
      dataValidation:
        profile === 'ci'
          ? 'data:validate:full'
          : profile === 'production'
            ? 'data:validate:build-inputs'
            : undefined
    });
    const manifest = await readBuildManifest();

    if (repositoryChecks) {
      await timed('search-names-check', () => runPnpm(['data:search-names:check'], env));
      await timed('check', () => checkRepository(env, true));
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
    const pages = manifest.publicLocales.flatMap((locale) =>
      manifest.routePaths.map((route) => localizedHref(route, locale))
    );
    if (fullIntegrity || cloudflare)
      await timed('route-verify', () => verifyBuildPageRoutes(pages));
    if (cloudflare) {
      await timed('cloudflare-static', () => prepareCloudflareStatic(cloudflare, manifest, pages));
      await timed('cloudflare-player-data', () =>
        runPnpm(['exec', 'tsx', 'scripts/deployment/cloudflare-player-data.ts'], env)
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
