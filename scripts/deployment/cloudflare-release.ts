import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { cloudflareTarget } from './cloudflare-static.js';

const workers = ['player', 'static'] as const;
type Worker = (typeof workers)[number];
type Target = 'preview' | 'production' | 'acceptance';
type LiveVersion = { id: string; commit?: string; tag?: string };
type VersionPair = Record<Worker, LiveVersion>;
type Release = { commit: string; tag: string };

interface ReleaseOperations {
  current(worker: Worker): Promise<LiveVersion>;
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

async function activeVersion(worker: Worker, target: Target): Promise<LiveVersion> {
  const deployment = JSON.parse(
    await wranglerCommand(worker, target, ['deployments', 'status', '--json'])
  ) as { versions: { version_id: string; percentage: number }[] };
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

async function currentPair(operations: Pick<ReleaseOperations, 'current'>): Promise<VersionPair> {
  const [player, site] = await Promise.all(workers.map((worker) => operations.current(worker)));
  return { player, static: site };
}

function assertPair(actual: VersionPair, expected: VersionPair) {
  for (const worker of workers)
    assert.equal(actual[worker].id, expected[worker].id, worker + ' active version changed');
}

export function assertConsistentBaseline({ player, static: site }: VersionPair) {
  if (player.commit && site.commit)
    assert.equal(player.commit, site.commit, 'The current Workers report different commit SHAs');
  if (player.tag && site.tag)
    assert.equal(player.tag, site.tag, 'The current Workers belong to different releases');
}

async function restoreVersion(
  worker: Worker,
  previous: LiveVersion,
  release: Release,
  operations: ReleaseOperations
) {
  const current = await operations.current(worker);
  if (current.id === previous.id) return;
  assert.ok(
    belongsToRelease(current, release),
    worker + ' version ' + current.id + ' was changed outside this release'
  );
  await operations.rollback(worker, previous.id);
}

export async function publishPair(
  previous: VersionPair,
  release: Release,
  operations: ReleaseOperations
) {
  assertConsistentBaseline(previous);
  const baseline = await currentPair(operations);
  await operations.record('Active versions before publishing', baseline);
  assertPair(baseline, previous);

  try {
    await operations.deploy('player');
    const player = await operations.current('player');
    assert.ok(belongsToRelease(player, release), 'The new Player version is not active');
    assert.equal(
      (await operations.current('static')).id,
      previous.static.id,
      'Static version changed during Player deployment'
    );
    await operations.deploy('static');

    const deployed = await currentPair(operations);
    await operations.record('Published versions', deployed);
    assert.equal(deployed.player.id, player.id, 'Player version changed during Static deployment');
    assert.ok(belongsToRelease(deployed.static, release), 'The new Static version is not active');
    await operations.smoke(false);
    assertPair(await currentPair(operations), deployed);
    await operations.record('Verified release', { ...release, versions: deployed });
  } catch (failure) {
    await operations.record('Release failed', String(failure));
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
    assert.ok(belongsToRelease(version, release), 'The new Acceptance version is not active');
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
    await record('Version pair to restore on failure', previous);
    assertConsistentBaseline(previous);
    await mkdir(path.dirname(baselineFile), { recursive: true });
    await writeFile(baselineFile, JSON.stringify({ target, release, previous }), { flag: 'wx' });
    return;
  }

  const snapshot = JSON.parse(await readFile(baselineFile, 'utf8')) as {
    target: Target;
    release: Release;
    previous: VersionPair;
  };
  assert.equal(snapshot.target, target);
  assert.deepEqual(snapshot.release, release);
  await publishPair(snapshot.previous, release, {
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
      remoteSmoke(target, rollback, rollback ? snapshot.previous.static.commit : commit),
    record
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename))
  await main();
