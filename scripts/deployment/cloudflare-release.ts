import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { unstable_readConfig } from 'wrangler';
import { cloudflareTarget } from './cloudflare-static.js';

const workers = ['player', 'static'] as const;
type Worker = (typeof workers)[number];
type SiteTarget = 'preview' | 'production';
type Target = SiteTarget | 'acceptance';
type LiveVersion = { id: string; commit?: string; tag?: string };
type VersionPair = Record<Worker, LiveVersion>;
type DeploymentState = Record<Worker, LiveVersion | null>;
type Release = { commit: string; tag: string };
type Deployment = { versions: { version_id: string; percentage: number }[] };

interface ReleaseOperations {
  current(worker: Worker): Promise<LiveVersion | null>;
  deploy(worker: Worker): Promise<void>;
  rollback(worker: Worker, id: string): Promise<void>;
  smoke(rollback: boolean): Promise<void>;
  record(label: string, details: unknown): Promise<void>;
}

const configs = { player: 'wrangler.player.jsonc', static: 'wrangler.jsonc' };
const baselineFile = '.wrangler/release-baseline.json';
const playerBundle = '.wrangler/player-upload/player.js';
const shaPattern = /^[0-9a-f]{40}$/;
const tagPattern = /^gh-[0-9]+-[0-9]+$/;
const versionPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const exec = promisify(execFile);
const require = createRequire(import.meta.url);
const wrangler = path.join(
  path.dirname(require.resolve('wrangler/package.json')),
  'bin/wrangler.js'
);
const tsx = path.join(path.dirname(require.resolve('tsx/package.json')), 'dist/cli.mjs');

async function command(
  entry: string,
  args: string[],
  timeout: number,
  env = process.env
): Promise<string> {
  const { stdout, stderr } = await exec(process.execPath, [entry, ...args], {
    timeout,
    env,
    windowsHide: true
  });
  if (stderr) process.stderr.write(stderr);
  return stdout;
}

async function wranglerCommand(worker: Worker, target: Target, args: string[], timeout = 45_000) {
  return command(wrangler, [...args, '--config', configs[worker], '--env', target], timeout);
}

export async function previewDeployment(worker: Worker): Promise<Deployment | null> {
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
  assert.ok(account && token, 'Preview deployment lookup requires Cloudflare credentials');
  const { name } = unstable_readConfig({ config: configs[worker], env: 'preview' });
  assert.ok(name, 'Missing Preview ' + worker + ' Worker name');

  // Wrangler's status output loses the HTTP status when the API returns an error.
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/workers/scripts/${encodeURIComponent(name)}/deployments`;
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token },
    redirect: 'error',
    signal: AbortSignal.timeout(45_000)
  });
  const body = (await response.json().catch((cause: unknown) => {
    throw new Error(`${name} deployment lookup returned invalid JSON (HTTP ${response.status})`, {
      cause
    });
  })) as { success?: boolean; errors?: { code: number }[]; result?: { deployments: Deployment[] } };

  if (
    response.status === 404 &&
    body.success === false &&
    body.errors?.length === 1 &&
    body.errors[0].code === 10007
  )
    return null;

  assert.ok(
    response.ok && body.success === true,
    `${name} deployment lookup failed (HTTP ${response.status}): ${JSON.stringify(body.errors)}`
  );
  const deployment = body.result?.deployments?.[0];
  assert.ok(deployment, `${name} has no active deployment`);
  return deployment;
}

async function activeVersion(worker: Worker, target: Target): Promise<LiveVersion | null> {
  const deployment =
    target === 'preview'
      ? await previewDeployment(worker)
      : (JSON.parse(
          await wranglerCommand(worker, target, ['deployments', 'status', '--json'])
        ) as Deployment);
  if (deployment === null) return null;
  const [traffic] = deployment.versions;
  assert.ok(
    deployment.versions.length === 1 &&
      traffic.percentage === 100 &&
      versionPattern.test(traffic.version_id),
    worker + ' must have one active version at 100% traffic: ' + JSON.stringify(deployment.versions)
  );
  const version = JSON.parse(
    await wranglerCommand(worker, target, ['versions', 'view', traffic.version_id, '--json'])
  ) as { annotations?: Record<string, string> };
  const commit = version.annotations?.['workers/message'];
  const tag = version.annotations?.['workers/tag'];
  return {
    id: traffic.version_id,
    commit: commit && shaPattern.test(commit) ? commit : undefined,
    tag: tag && tagPattern.test(tag) ? tag : undefined
  };
}

function belongsToRelease(version: LiveVersion, release: Release): boolean {
  return version.commit === release.commit && version.tag === release.tag;
}

async function currentPair(
  operations: Pick<ReleaseOperations, 'current'>
): Promise<DeploymentState> {
  const [player, site] = await Promise.all(workers.map((worker) => operations.current(worker)));
  return { player, static: site };
}

function assertPair(actual: DeploymentState, expected: DeploymentState) {
  for (const worker of workers)
    assert.equal(actual[worker]?.id, expected[worker]?.id, worker + ' active version changed');
}

function hasVersionPair(state: DeploymentState): state is VersionPair {
  return state.player !== null && state.static !== null;
}

export function assertConsistentBaseline({ player, static: site }: VersionPair) {
  if (player.commit && site.commit)
    assert.equal(player.commit, site.commit, 'The current Workers report different commit SHAs');
  if (player.tag && site.tag)
    assert.equal(player.tag, site.tag, 'The current Workers belong to different releases');
}

function validateBaseline(target: SiteTarget, previous: DeploymentState) {
  if (hasVersionPair(previous)) assertConsistentBaseline(previous);
  else assert.equal(target, 'preview', 'Production requires two active Worker versions');
}

async function restoreVersion(
  worker: Worker,
  previous: LiveVersion,
  release: Release,
  operations: ReleaseOperations
) {
  const current = await operations.current(worker);
  assert.ok(current, worker + ' disappeared outside this release');
  if (current.id === previous.id) return;
  assert.ok(
    belongsToRelease(current, release),
    worker + ' version ' + current.id + ' was changed outside this release'
  );
  await operations.rollback(worker, previous.id);
}

export async function publishPair(
  previous: DeploymentState,
  release: Release,
  operations: ReleaseOperations,
  target: SiteTarget = 'production'
) {
  validateBaseline(target, previous);
  const baseline = await currentPair(operations);
  await operations.record('Active versions before publishing', baseline);
  assertPair(baseline, previous);

  const [first, second] = hasVersionPair(previous) ? workers : (['static', 'player'] as const);
  try {
    await operations.deploy(first);
    const firstVersion = await operations.current(first);
    assert.ok(
      firstVersion && belongsToRelease(firstVersion, release),
      `${first} release is not active`
    );
    assert.equal(
      (await operations.current(second))?.id,
      previous[second]?.id,
      `${second} active version changed during ${first} deployment`
    );
    await operations.deploy(second);

    const deployed = await currentPair(operations);
    await operations.record('Published versions', deployed);
    assert.equal(
      deployed[first]?.id,
      firstVersion.id,
      `${first} active version changed during ${second} deployment`
    );
    const secondVersion = deployed[second];
    assert.ok(
      secondVersion && belongsToRelease(secondVersion, release),
      `${second} release is not active`
    );
    await operations.smoke(false);
    assertPair(await currentPair(operations), deployed);
    await operations.record('Verified release', { ...release, versions: deployed });
  } catch (failure) {
    await operations.record('Release failed', String(failure));
    if (!hasVersionPair(previous)) {
      const observed = await Promise.allSettled(
        workers.map((worker) => operations.current(worker))
      );
      await operations.record('Preview bootstrap incomplete', {
        active: Object.fromEntries(
          observed.map((result, index) => [
            workers[index],
            result.status === 'fulfilled' ? result.value : { error: String(result.reason) }
          ])
        ),
        recovery: 'Workers were preserved. Check the active versions and routes before retrying.'
      });
      throw failure;
    }
    const recoveryErrors: unknown[] = [];
    for (const worker of ['static', 'player'] as const) {
      try {
        await restoreVersion(worker, previous[worker], release, operations);
      } catch (error) {
        recoveryErrors.push(error);
      }
    }
    try {
      const recovered = await currentPair(operations);
      await operations.record('Active versions after recovery attempt', recovered);
      assertPair(recovered, previous);
      await operations.smoke(true);
      assertPair(await currentPair(operations), previous);
    } catch (error) {
      recoveryErrors.push(error);
    }
    if (recoveryErrors.length) {
      await operations.record('Recovery incomplete', recoveryErrors.map(String));
      throw new AggregateError(
        [failure, ...recoveryErrors],
        'Release and recovery failed. Review the recorded versions before resuming deployment.',
        { cause: failure }
      );
    }
    await operations.record('Previous version pair restored and smoke tested', previous);
    throw failure;
  }
}

async function record(label: string, details: unknown) {
  const serialized = JSON.stringify(details);
  console.log('[cloudflare] ' + label + ' ' + serialized);
  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(
      process.env.GITHUB_STEP_SUMMARY,
      '**' + label + '**\n\n    ' + serialized + '\n\n'
    ).catch((error: unknown) => console.warn('[cloudflare] Could not update run summary:', error));
  }
}

async function deploy(worker: Worker, target: Target, release: Release) {
  const bundle = worker === 'player' ? [playerBundle, '--no-bundle', '--no-minify'] : [];
  const output = await wranglerCommand(
    worker,
    target,
    ['deploy', ...bundle, '--no-autoconfig', '--message', release.commit, '--tag', release.tag],
    420_000
  );
  process.stdout.write(output);
}

async function remoteSmoke(target: 'preview' | 'production', rollback: boolean, sha?: string) {
  const origin =
    target === 'preview' ? 'https://cf-preview.hsrarchive.cc' : 'https://hsrarchive.cc';
  const staticArgs = [
    'scripts/deployment/cloudflare-static-smoke.ts',
    origin,
    ...(target === 'preview' ? ['--preview'] : []),
    ...(rollback ? ['--stable-only'] : []),
    ...(sha ? ['--expected-sha=' + sha] : [])
  ];
  const playerArgs = [
    'scripts/deployment/cloudflare-player-edge-smoke.ts',
    origin,
    '--routing-only'
  ];
  const env = { ...process.env };
  delete env.CLOUDFLARE_API_TOKEN;
  delete env.CLOUDFLARE_ACCOUNT_ID;
  for (let attempt = 1; ; attempt++) {
    try {
      for (const args of [staticArgs, playerArgs])
        process.stdout.write(await command(tsx, args, 110_000, env));
      return;
    } catch (error) {
      if (attempt === 3) throw error;
      console.warn('[cloudflare] Edge smoke attempt ' + attempt + ' failed: ' + String(error));
      await delay(5_000);
    }
  }
}

async function main() {
  const [operation, value] = process.argv.slice(2);
  const commit = process.env.GITHUB_SHA ?? '';
  const tag = 'gh-' + process.env.GITHUB_RUN_ID + '-' + process.env.GITHUB_RUN_ATTEMPT;
  assert.ok(shaPattern.test(commit) && tagPattern.test(tag), 'Expected a GitHub Actions release');
  const release = { commit, tag };

  if (operation === 'acceptance') {
    await deploy('player', 'acceptance', release);
    const version = await activeVersion('player', 'acceptance');
    assert.ok(
      version && belongsToRelease(version, release),
      'The new Acceptance version is not active'
    );
    await record('Published Acceptance Player Worker', version);
    return;
  }

  const target = cloudflareTarget(value);
  assert.ok(
    target && (operation === 'snapshot' || operation === 'publish'),
    'Invalid release target'
  );
  const current = (worker: Worker) => activeVersion(worker, target);
  if (operation === 'snapshot') {
    await record('Cloudflare ' + target + ' release', release);
    const previous = await currentPair({ current });
    await record(
      hasVersionPair(previous)
        ? 'Version pair to restore on failure'
        : 'Incomplete Worker baseline',
      previous
    );
    validateBaseline(target, previous);
    await mkdir(path.dirname(baselineFile), { recursive: true });
    await writeFile(baselineFile, JSON.stringify({ target, release, previous }), { flag: 'wx' });
    return;
  }

  const snapshot = JSON.parse(await readFile(baselineFile, 'utf8')) as {
    target: Target;
    release: Release;
    previous: DeploymentState;
  };
  assert.equal(snapshot.target, target);
  assert.deepEqual(snapshot.release, release);
  await publishPair(
    snapshot.previous,
    release,
    {
      current,
      deploy: (worker) => deploy(worker, target, release),
      rollback: async (worker, id) => {
        process.stdout.write(
          await wranglerCommand(worker, target, [
            'rollback',
            id,
            '--message',
            'Restore ' + tag,
            '--yes'
          ])
        );
      },
      smoke: (rollback) =>
        remoteSmoke(target, rollback, rollback ? snapshot.previous.static?.commit : commit),
      record
    },
    target
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename))
  await main();
