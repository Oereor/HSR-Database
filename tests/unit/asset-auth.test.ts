import { execFileSync } from 'node:child_process';
import { lstat, mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { assetGitEnvironment, withAssetGit } from '../../scripts/deployment/asset-auth';
import { buildEnvironment } from '../../scripts/deployment/asset-env';
import { HSR_ASSETS_REPOSITORY, readUpstreamLock } from '../../scripts/deployment/lock';
import { resolveFormalAssetSource } from '../../scripts/deployment/formal-assets';
import { siteRoot, upstreamRoot } from '../../scripts/deployment/prepare';

const scratch: string[] = [];

afterEach(async () => {
  for (const root of scratch.splice(0)) await rm(root, { recursive: true, force: true });
});

async function fixture() {
  await mkdir(upstreamRoot, { recursive: true });
  const root = await mkdtemp(path.join(upstreamRoot, 'auth-test-'));
  scratch.push(root);
  return root;
}

it('removes the private token from ordinary Git and build environments', () => {
  expect(
    buildEnvironment({ HSR_ASSETS_TOKEN: 'fixture', HTTPS_PROXY: 'http://proxy.test:7890' })
  ).toEqual({ HTTPS_PROXY: 'http://proxy.test:7890' });
});

it('isolates the private Git request from ambient traces, helpers and redirects', () => {
  const env = assetGitEnvironment(
    {
      HSR_ASSETS_TOKEN: 'fixture',
      HTTPS_PROXY: 'http://proxy.test:7890',
      GIT_TRACE2_EVENT: 'trace.log',
      GIT_TRACE_CURL: '1',
      GIT_CURL_VERBOSE: '1',
      GIT_CONFIG_PARAMETERS: 'fixture',
      GIT_SSL_NO_VERIFY: '1'
    },
    path.join(upstreamRoot, 'fixture', 'askpass')
  );
  expect(env.HTTPS_PROXY).toBe('http://proxy.test:7890');
  expect(env.GIT_ASKPASS).toMatch(/askpass$/);
  expect(
    Object.keys(env).some((key) =>
      /^GIT_TRACE|^GIT_CURL_VERBOSE$|^GIT_CONFIG_PARAMETERS$|^GIT_SSL_NO_VERIFY$/.test(key)
    )
  ).toBe(false);
  expect(
    Object.entries(env).some(
      ([key, value]) =>
        key.startsWith('GIT_CONFIG_KEY_') &&
        value === 'http.followRedirects' &&
        env[key.replace('_KEY_', '_VALUE_')] === 'false'
    )
  ).toBe(true);
  expect(
    Object.entries(env).some(([key, value]) => key.startsWith('GIT_CONFIG_') && value === 'fixture')
  ).toBe(false);
});

it('uses Git askpass for the exact authenticated repository and removes the helper afterwards', async () => {
  const root = await fixture();
  const token = 'synthetic-asset-token';
  let helperPath = '';
  const privateGit = vi.fn(async (_args, cwd: string | undefined, env: NodeJS.ProcessEnv) => {
    helperPath = env.GIT_ASKPASS ?? '';
    expect((await lstat(helperPath)).isFile()).toBe(true);
    const credential = (repo: string) =>
      execFileSync('git', ['credential', 'fill'], {
        cwd,
        env: { ...env, GIT_TERMINAL_PROMPT: '0' },
        input: `protocol=https\nhost=github.com\npath=${repo}\n\n`,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe']
      });
    expect(credential('Oereor/HSR-Assets.git').includes(`password=${token}`)).toBe(true);
    expect(() => credential('Oereor/TurnBasedGameData.git')).toThrow();
    return `${'a'.repeat(40)}\tHEAD`;
  });

  await expect(
    withAssetGit(
      root,
      HSR_ASSETS_REPOSITORY,
      { HSR_ASSETS_TOKEN: token },
      (git) => git(['ls-remote', HSR_ASSETS_REPOSITORY, 'HEAD']),
      privateGit
    )
  ).resolves.toContain('HEAD');
  expect(privateGit).toHaveBeenCalledOnce();
  await expect(lstat(helperPath)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('rejects other repositories and missing credentials before spawning private Git', async () => {
  const root = await fixture();
  const privateGit = vi.fn();
  const wrongRepo = 'https://github.com/Oereor/TurnBasedGameData.git';
  await expect(withAssetGit(root, wrongRepo, {}, async () => '', privateGit)).rejects.toThrow(
    /repository URL/
  );
  await expect(
    withAssetGit(
      root,
      HSR_ASSETS_REPOSITORY,
      {},
      (git) => git(['ls-remote', wrongRepo, 'HEAD']),
      privateGit
    )
  ).rejects.toThrow(/reference query/);
  await expect(
    withAssetGit(
      root,
      HSR_ASSETS_REPOSITORY,
      {},
      (git) => git(['ls-remote', HSR_ASSETS_REPOSITORY, 'HEAD']),
      privateGit
    )
  ).rejects.toThrow(/HSR_ASSETS_TOKEN/);
  expect(privateGit).not.toHaveBeenCalled();
});

it('refuses a formal asset checkout at a different commit', async () => {
  const lock = await readUpstreamLock(siteRoot);
  await expect(resolveFormalAssetSource(lock, { HSR_ASSET_ROOT: '.', CI: 'true' })).rejects.toThrow(
    new RegExp(lock.hsrAssets.commit)
  );
});
