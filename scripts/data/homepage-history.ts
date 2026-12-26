import { mkdir, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { UpstreamPin } from '../deployment/lock.js';
import { readUpstreamLock } from '../deployment/lock.js';
import { writeFileAtomically } from '../deployment/write-file.js';
import { siteRoot } from './paths.js';
import { parseGameVersion, canonicalJsonDigest } from './source-metadata.js';
import { parseRawJson } from './raw.js';
import {
  commitSubject,
  gitShaPattern,
  historyGit,
  readLocalHistoryCommit,
  type HistoryCommit,
  type RootTree
} from './homepage-evidence.js';
import {
  assertBaseline,
  extractHomepageIds,
  selectPreviousVersion,
  type HomepageBaseline
} from './homepage.js';

export const identityTables = [
  'AvatarConfig',
  'AvatarConfigLD',
  'EquipmentConfig',
  'RelicSetConfig',
  'MonsterTemplateConfig'
] as const;
export interface HistoryReader {
  commit(sha: string): Promise<HistoryCommit>;
  table(sha: string, name: string): Promise<Array<Record<string, unknown>>>;
}
export function githubHistoryReader(pin: UpstreamPin): HistoryReader {
  const match = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\.git$/.exec(pin.repository);
  if (!match) throw new Error('Homepage history requires a GitHub repository');
  const repository = match[1];
  const request = async (url: string, authenticated = false) => {
    const response = await fetch(url, {
      headers:
        authenticated && process.env.GITHUB_TOKEN
          ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }
          : {},
      signal: AbortSignal.timeout(60_000)
    });
    if (!response.ok) throw new Error(`Homepage history request failed: ${response.status} ${url}`);
    return response;
  };
  const gitApi = `https://api.github.com/repos/${repository}/git`;
  const readCommit = async (sha: string) => {
    const value = await (await request(`${gitApi}/commits/${sha}`, true)).json();
    const parent = value.parents?.[0]?.sha;
    if (
      value.sha !== sha ||
      typeof value.message !== 'string' ||
      !gitShaPattern.test(value.tree?.sha) ||
      !Array.isArray(value.parents) ||
      (value.parents.length > 0 && !gitShaPattern.test(parent))
    )
      throw new Error('Homepage API commit identity or metadata mismatch');
    return {
      sha,
      subject: commitSubject(value.message),
      parent: parent ?? null,
      tree: value.tree.sha as string
    };
  };
  const readTree = async (sha: string): Promise<RootTree> => {
    const value = await (await request(`${gitApi}/trees/${sha}`, true)).json();
    if (value.sha !== sha || value.truncated !== false || !Array.isArray(value.tree))
      throw new Error('Homepage API incomplete root tree');
    return {
      sha,
      entries: value.tree.map(({ path, mode, sha }: RootTree['entries'][number]) => ({
        path,
        mode,
        sha
      }))
    };
  };
  return {
    commit: (sha) => readHistoryCommit(sha, readCommit, readTree),
    async table(sha, name) {
      const response = await request(
        `https://raw.githubusercontent.com/${repository}/${sha}/ExcelOutput/${name}.json`
      );
      const value = parseRawJson<
        Array<Record<string, unknown>> | Record<string, Record<string, unknown>>
      >(await response.text());
      return Array.isArray(value) ? value : Object.values(value);
    }
  };
}

/** Explicit offline bootstrap, never changes the supplied repository. */
export function localHistoryReader(root: string): HistoryReader {
  const git = (...args: string[]) => historyGit(root, args);
  const readTree = (sha: string): RootTree => ({
    sha,
    entries: git('ls-tree', '-z', sha)
      .split('\0')
      .filter(Boolean)
      .map((entry) => {
        const match = /^(\d+) \w+ ([a-f0-9]{40})\t([\s\S]+)$/.exec(entry);
        if (!match) throw new Error('Homepage invalid local tree entry');
        const [, mode, sha, path] = match;
        return { path, mode, sha };
      })
  });
  return {
    commit: (sha) => readHistoryCommit(sha, (id) => readLocalHistoryCommit(root, id), readTree),
    async table(sha, name) {
      const value = parseRawJson<
        Array<Record<string, unknown>> | Record<string, Record<string, unknown>>
      >(git('show', `${sha}:ExcelOutput/${name}.json`));
      return Array.isArray(value) ? value : Object.values(value);
    }
  };
}

async function readHistoryCommit(
  sha: string,
  readCommit: (
    sha: string
  ) => (HistoryCommit & { tree: string }) | Promise<HistoryCommit & { tree: string }>,
  readTree: (sha: string) => RootTree | Promise<RootTree>
): Promise<HistoryCommit> {
  const { tree, ...commit } = await readCommit(sha);
  if (parseGameVersion(commit.subject).gameVersion || !commit.parent) return commit;
  const parent = await readCommit(commit.parent);
  const [before, after] = await Promise.all([readTree(parent.tree), readTree(tree)]);
  return { ...commit, metadataOnly: { before, after } };
}

export async function refreshHomepageBaseline(
  root: string,
  pin: UpstreamPin,
  reader = githubHistoryReader(pin),
  publish = true
): Promise<HomepageBaseline> {
  const directory = path.join(root, 'data/homepage');
  const cached: HomepageBaseline[] = [];
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const file of files) {
    if (!/^[a-f0-9]{40}\.json$/.test(file)) continue;
    const value: HomepageBaseline = JSON.parse(await readFile(path.join(directory, file), 'utf8'));
    assertBaseline(value);
    if (`${value.evidence[0].sha}.json` !== file) throw new Error('Homepage cached pin mismatch');
    if (value.repository === pin.repository) cached.push(value);
  }
  const exact = cached.find((entry) => entry.evidence[0].sha === pin.commit);
  if (exact) return exact;
  const known = new Map(
    cached.flatMap((entry) => entry.evidence.map((commit) => [commit.sha, commit] as const))
  );
  const evidence: HistoryCommit[] = [];
  const seen = new Set<string>();
  let sha: string | null = pin.commit;
  let version: string | null = null;
  while (sha && evidence.length < 2000) {
    if (seen.has(sha)) throw new Error('Homepage cyclic history evidence');
    const commit: HistoryCommit = known.get(sha) ?? (await reader.commit(sha));
    if (!commit || commit.sha !== sha) throw new Error('Homepage invalid history chain');
    seen.add(sha);
    const parsed = parseGameVersion(commit.subject).gameVersion;
    evidence.push(commit);
    version ??= parsed;
    if (parsed && parsed !== version) break;
    sha = commit.parent;
  }
  const { versionCommit, ...selected } = selectPreviousVersion(evidence);
  if (
    cached.some(
      (entry) =>
        entry.gameVersion === selected.gameVersion &&
        entry.baselineCommit !== selected.baselineCommit
    )
  )
    throw new Error(
      'Homepage same-version baseline changed; upstream history requires investigation'
    );
  const reusable = cached.find((entry) => entry.baselineCommit === selected.baselineCommit);
  const ids =
    reusable?.ids ??
    extractHomepageIds(
      Object.fromEntries(
        await Promise.all(
          identityTables.map(async (name) => [
            name,
            await reader.table(selected.baselineCommit, name)
          ])
        )
      )
    );
  const contents = {
    schemaVersion: 1 as const,
    repository: pin.repository,
    ...selected,
    ...(versionCommit === pin.commit ? {} : { versionCommit }),
    evidence,
    ids
  };
  const result = { ...contents, digest: canonicalJsonDigest(contents) };
  assertBaseline(result);
  if (publish) {
    await mkdir(directory, { recursive: true });
    await writeFileAtomically(
      path.join(directory, `${pin.commit}.json`),
      `${JSON.stringify(result, null, 2)}\n`
    );
  }
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sourceIndex = process.argv.indexOf('--source-root');
  const source = sourceIndex >= 0 ? process.argv[sourceIndex + 1] : undefined;
  if (sourceIndex >= 0 && !source) throw new Error('--source-root requires a path');
  const lock = await readUpstreamLock(siteRoot);
  const result = await refreshHomepageBaseline(
    siteRoot,
    lock.turnBasedGameData,
    source ? localHistoryReader(path.resolve(source)) : undefined
  );
  console.log(
    `[homepage] v${result.gameVersion} baseline v${result.baselineVersion} @ ${result.baselineCommit}`
  );
}
