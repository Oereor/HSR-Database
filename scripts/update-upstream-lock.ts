import { parseUpstreamLock, type UpstreamLock } from './deployment/lock.js';
import { runGit, type GitCommandRunner } from './deployment/git.js';
import { withAssetGit } from './deployment/asset-auth.js';
import { resolveUpstreamRoot } from './deployment/prepare.js';

type UpstreamName = 'turnBasedGameData' | 'hsrAssets';
const upstreamNames: UpstreamName[] = ['turnBasedGameData', 'hsrAssets'];

export function parseLsRemoteHead(output: string): string {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length !== 1) throw new Error('[upstream] git ls-remote 返回格式异常');
  const match = /^([0-9a-f]{40})\s+HEAD$/i.exec(lines[0]);
  if (!match) throw new Error('[upstream] git ls-remote 返回空值或非法 SHA');
  return match[1].toLowerCase();
}

export function candidateLock(value: unknown, heads: Record<UpstreamName, string>): UpstreamLock {
  const lock = parseUpstreamLock(value);
  for (const name of upstreamNames) {
    const sha = heads[name];
    if (typeof sha !== 'string' || !/^[0-9a-f]{40}$/i.test(sha))
      throw new Error('[upstream] ' + name + ' 最新 SHA 无效');
    lock[name].commit = sha.toLowerCase();
  }
  return lock;
}

export async function queryUpstreamHeads(
  siteRoot: string,
  lock: UpstreamLock,
  runner = runGit,
  env = process.env
): Promise<Record<UpstreamName, string>> {
  const latestEntries = await Promise.all(
    upstreamNames.map(async (name) => {
      const query = (git: GitCommandRunner) => git(['ls-remote', lock[name].repository, 'HEAD']);
      const output =
        name === 'hsrAssets' && runner === runGit
          ? await withAssetGit(resolveUpstreamRoot(siteRoot), lock.hsrAssets.repository, env, query)
          : await query(runner);
      return [name, parseLsRemoteHead(output)] as const;
    })
  );
  return Object.fromEntries(latestEntries) as Record<UpstreamName, string>;
}
