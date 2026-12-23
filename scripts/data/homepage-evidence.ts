import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

export const gitShaPattern = /^[a-f0-9]{40}$/;

export interface RootTreeEntry {
  path: string;
  mode: string;
  sha: string;
}

export interface RootTree {
  sha: string;
  entries: RootTreeEntry[];
}

export interface HistoryCommit {
  sha: string;
  subject: string;
  parent: string | null;
  metadataOnly?: { before: RootTree; after: RootTree };
}

const treeModes = new Set(['040000', '100644', '100755', '120000', '160000']);
const metadataPaths = new Set([
  '.gitattributes',
  '.gitignore',
  'README.md',
  'LICENSE',
  'LICENSE.md'
]);

function validatedTreeEntries(tree: RootTree): Map<string, RootTreeEntry> {
  if (!tree || !gitShaPattern.test(tree.sha) || !Array.isArray(tree.entries))
    throw new Error('Homepage incomplete root tree evidence');
  const entries = new Map<string, RootTreeEntry>();
  for (const entry of tree.entries) {
    if (
      !entry ||
      typeof entry.path !== 'string' ||
      !entry.path ||
      entry.path === '.' ||
      entry.path === '..' ||
      /[/\0]/.test(entry.path) ||
      entries.has(entry.path) ||
      !treeModes.has(entry.mode) ||
      !gitShaPattern.test(entry.sha)
    )
      throw new Error('Homepage invalid root tree entry');
    entries.set(entry.path, entry);
  }
  // Re-create Git's tree object ID so missing or clipped listings fail offline too.
  const items = [...entries.values()].map(({ path, mode, sha }) => ({
    sortKey: Buffer.from(mode === '040000' ? `${path}/` : path),
    bytes: Buffer.concat([
      Buffer.from(`${mode.replace(/^0/, '')} ${path}\0`),
      Buffer.from(sha, 'hex')
    ])
  }));
  items.sort((a, b) => a.sortKey.compare(b.sortKey));
  const body = Buffer.concat(items.map(({ bytes }) => bytes));
  const actual = createHash('sha1').update(`tree ${body.length}\0`).update(body).digest('hex');
  if (actual !== tree.sha) throw new Error('Homepage root tree identity mismatch');
  return entries;
}

export function assertMetadataOnly(commit: HistoryCommit, parent: HistoryCommit | undefined) {
  const proof = commit.metadataOnly;
  if (!proof || !parent || commit.parent !== parent.sha)
    throw new Error(`Homepage missing metadata-only version evidence at ${commit.sha}`);
  if (parent.metadataOnly && proof.before?.sha !== parent.metadataOnly.after?.sha)
    throw new Error('Homepage disconnected root tree evidence');
  const before = validatedTreeEntries(proof.before);
  const after = validatedTreeEntries(proof.after);
  let changed = false;
  for (const name of new Set([...before.keys(), ...after.keys()])) {
    const previous = before.get(name);
    const next = after.get(name);
    if (previous?.mode === next?.mode && previous?.sha === next?.sha) continue;
    const regularFile = (entry: RootTreeEntry | undefined) =>
      !entry || entry.mode === '100644' || entry.mode === '100755';
    if (!metadataPaths.has(name) || !regularFile(previous) || !regularFile(next))
      throw new Error(
        `Homepage unrecognized version changes non-metadata path ${name} at ${commit.sha}`
      );
    changed = true;
  }
  if (!changed) throw new Error(`Homepage missing metadata changes at ${commit.sha}`);
}

export function commitSubject(message: string): string {
  return message.split('\n', 1)[0];
}

export function historyGit(root: string, args: string[], input?: string): string {
  return execFileSync(
    'git',
    [
      '--no-replace-objects',
      '--no-lazy-fetch',
      '-c',
      `safe.directory=${root.replaceAll('\\', '/')}`,
      '-C',
      root,
      ...args
    ],
    { encoding: 'utf8', input, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }
  );
}

export function readLocalHistoryCommit(
  root: string,
  sha: string
): HistoryCommit & { tree: string } {
  if (!gitShaPattern.test(sha)) throw new Error('Homepage invalid commit identity');
  // Read the stored first-parent header even when Git marks this commit shallow.
  const response = historyGit(root, ['cat-file', '--batch'], `${sha}\n`);
  const objectStart = response.indexOf('\n');
  const [actual, type] = response.slice(0, objectStart).split(' ');
  if (actual !== sha || type !== 'commit')
    throw new Error(`Homepage local commit identity mismatch at ${sha}`);
  const object = response.slice(objectStart + 1, -1);
  const messageStart = object.indexOf('\n\n');
  const headers = object.slice(0, messageStart).split('\n');
  const tree = headers[0]?.slice('tree '.length);
  const parent =
    headers.find((line) => line.startsWith('parent '))?.slice('parent '.length) ?? null;
  if (
    messageStart < 0 ||
    !headers[0]?.startsWith('tree ') ||
    !gitShaPattern.test(tree) ||
    (parent !== null && !gitShaPattern.test(parent))
  )
    throw new Error(`Homepage invalid Git commit object at ${sha}`);
  return { sha, subject: commitSubject(object.slice(messageStart + 2)), parent, tree };
}
