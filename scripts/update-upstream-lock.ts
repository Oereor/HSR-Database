import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import {
  LOCK_FILE,
  parseUpstreamLock,
  readUpstreamLock,
  type UpstreamLock
} from './deployment/lock.js';
import { runGit, type GitCommandRunner } from './deployment/git.js';
import { withAssetGit } from './deployment/asset-auth.js';
import { resolveUpstreamRoot } from './deployment/prepare.js';
import { writeFileAtomically } from './deployment/write-file.js';
import { validateCandidateAssets, withCandidateData } from './upstream-candidate.js';

export type UpstreamName = 'turnBasedGameData' | 'hsrAssets';

export interface UpstreamUpdate {
  name: UpstreamName;
  repository: string;
  pinnedSha: string;
  latestSha: string;
  selectedSha: string;
  changed: boolean;
}

export interface UpstreamUpdateResult {
  lock: UpstreamLock;
  updates: UpstreamUpdate[];
  changed: boolean;
}

export type LockWriter = (file: string, contents: string) => Promise<void>;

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

export function compareAndUpdateLock(
  value: unknown,
  latest: Record<UpstreamName, string>
): UpstreamUpdateResult {
  const lock = parseUpstreamLock(value);
  const updates = upstreamNames.map((name) => {
    const latestSha = latest[name];
    if (typeof latestSha !== 'string' || !/^[0-9a-f]{40}$/i.test(latestSha))
      throw new Error(`[upstream] ${name} 最新 SHA 无效`);
    const normalizedLatest = latestSha.toLowerCase();
    return {
      name,
      repository: lock[name].repository,
      pinnedSha: lock[name].commit,
      latestSha: normalizedLatest,
      selectedSha: normalizedLatest,
      changed: lock[name].commit !== normalizedLatest
    };
  });
  const next: UpstreamLock = {
    schemaVersion: lock.schemaVersion,
    turnBasedGameData: {
      repository: lock.turnBasedGameData.repository,
      commit: updates[0].latestSha
    },
    hsrAssets: {
      repository: lock.hsrAssets.repository,
      commit: updates[1].latestSha
    }
  };
  return { lock: next, updates, changed: updates.some((entry) => entry.changed) };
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

async function evaluateUpstreamCandidate(
  _root: string,
  current: UpstreamLock,
  candidate: UpstreamLock
) {
  return withCandidateData(
    candidate,
    { env: process.env, signatures: 'preserve' },
    async (staged) => ({
      hsrAssets: (await validateCandidateAssets(current, candidate, staged, process.env)).pin,
      homepage: staged.homepage,
      baselineContents: staged.baselineContents
    })
  );
}

export async function updateUpstreamLockFile(
  siteRoot: string,
  {
    runner = runGit,
    writer = writeFileAtomically,
    evaluate = evaluateUpstreamCandidate
  }: {
    runner?: GitCommandRunner;
    writer?: LockWriter;
    evaluate?: typeof evaluateUpstreamCandidate;
  } = {}
): Promise<UpstreamUpdateResult> {
  const lock = await readUpstreamLock(siteRoot);
  const latest = await queryUpstreamHeads(siteRoot, lock, runner);
  const result = compareAndUpdateLock(lock, latest);
  if (result.changed) {
    const validated = await evaluate(siteRoot, lock, result.lock);
    result.lock.hsrAssets = validated.hsrAssets;
    for (const entry of result.updates) {
      entry.selectedSha = result.lock[entry.name].commit;
      entry.changed = entry.pinnedSha !== entry.selectedSha;
    }
    result.changed = result.updates.some(({ changed }) => changed);
    if (result.changed) {
      await mkdir(path.join(siteRoot, 'data/homepage'), { recursive: true });
      await writer(path.join(siteRoot, validated.homepage), validated.baselineContents);
      const file = path.join(siteRoot, LOCK_FILE);
      await writer(file, `${JSON.stringify(result.lock, null, 2)}\n`);
    }
  }
  for (const entry of result.updates) {
    console.log(`[upstream] ${entry.name}`);
    console.log(`  pinned: ${entry.pinnedSha}`);
    console.log(`  latest: ${entry.latestSha}`);
    console.log(`  selected: ${entry.selectedSha}`);
  }
  return result;
}
