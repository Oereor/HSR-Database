import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { sourceCommit } from './paths.js';
import { readLocalHistoryCommit } from './homepage-evidence.js';

export interface GameVersionMetadata {
  gameVersionFull: string | null;
  gameVersion: string | null;
}

export interface PreparedSourceMetadata extends GameVersionMetadata {
  sourceCommit: string;
  sourceVersion: string;
  versionCommit?: string;
}

const OSPROD_VERSION_PATTERN = /^OSPRODWin(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:_|$)/;

export function parseGameVersion(sourceVersion: string): GameVersionMetadata {
  const match = sourceVersion.match(OSPROD_VERSION_PATTERN);
  if (!match) return { gameVersionFull: null, gameVersion: null };
  const [, major, minor, patch] = match;
  return {
    gameVersionFull: `${major}.${minor}.${patch}`,
    gameVersion: `${major}.${minor}`
  };
}

export async function readPreparedSourceMetadata(
  root: string,
  baselineRoot?: string
): Promise<PreparedSourceMetadata> {
  const commit = sourceCommit(root);
  const { subject: sourceVersion, parent, tree } = readLocalHistoryCommit(root, commit);
  const version = parseGameVersion(sourceVersion);
  if (version.gameVersion) return { sourceCommit: commit, sourceVersion, ...version };

  const { loadHomepageBaseline } = await import('./homepage.js');
  const baseline = await loadHomepageBaseline(commit, baselineRoot);
  const [head] = baseline.evidence;
  if (
    head.subject !== sourceVersion ||
    head.parent !== parent ||
    head.metadataOnly?.after.sha !== tree
  )
    throw new Error('Homepage version evidence does not match prepared source HEAD');
  const production = baseline.evidence.find(({ sha }) => sha === baseline.versionCommit);
  if (!production) throw new Error('Homepage prepared source has no production version');
  return {
    sourceCommit: commit,
    sourceVersion,
    versionCommit: production.sha,
    ...parseGameVersion(production.subject)
  };
}

export function canonicalJsonDigest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export async function readTextMapWithDigest(
  root: string,
  textMapCode: string
): Promise<{ value: Record<string, string>; digest: string }> {
  const value = JSON.parse(
    await readFile(path.join(root, 'TextMap', `TextMap${textMapCode}.json`), 'utf8')
  ) as Record<string, string>;
  return { value, digest: canonicalJsonDigest(value) };
}
