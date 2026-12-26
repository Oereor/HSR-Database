import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { assertInsideSite, siteRoot } from '../data/paths.js';
import { runGit } from '../deployment/git.js';
import { readUpstreamLock } from '../deployment/lock.js';
import { runPnpm } from '../deployment/run-pnpm.js';
import { buildEnvironment } from '../deployment/asset-env.js';
import { writeFileAtomically } from '../deployment/write-file.js';
import { withCandidateData } from '../upstream-candidate.js';
import { demandFingerprint } from './requirements.js';

const { values } = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: { 'data-pin': { type: 'string' }, out: { type: 'string' } }
});
const commit = values['data-pin'];
if (!commit || !/^[a-f0-9]{40}$/.test(commit) || !values.out)
  throw new Error('Usage: pnpm assets:requirements --data-pin <full SHA> --out <file>');
const output = path.resolve(siteRoot, values.out);
assertInsideSite(output);
const relativeOutput = path.relative(siteRoot, output).replaceAll('\\', '/');
if ((await runGit(['--literal-pathspecs', 'ls-files', '--', relativeOutput], siteRoot)).trim())
  throw new Error('Asset requirements output would replace a tracked website file');
const status = await runGit(['status', '--porcelain=v1', '--untracked-files=all'], siteRoot);
if (status.trim())
  throw new Error('Asset requirements must be exported from a clean website checkout');
const websiteCommit = (await runGit(['rev-parse', 'HEAD'], siteRoot)).trim();
const lock = await readUpstreamLock(siteRoot);
const dataPin = { ...lock.turnBasedGameData, commit };
await runPnpm(['messages:compile'], buildEnvironment());
await withCandidateData(
  { ...lock, turnBasedGameData: dataPin },
  { env: process.env, signatures: 'preserve' },
  async ({ manifest, demands }) => {
    if (!manifest.gameVersionFull || manifest.sourceCommit !== commit)
      throw new Error('Asset requirements need a verified game version and data pin');
    if (
      (await runGit(['rev-parse', 'HEAD'], siteRoot)).trim() !== websiteCommit ||
      (await runGit(['status', '--porcelain=v1', '--untracked-files=all'], siteRoot)).trim()
    )
      throw new Error('Website checkout changed during requirements generation');
    const document = {
      schemaVersion: 1,
      websiteCommit,
      dataPin,
      gameVersion: manifest.gameVersionFull,
      demandFingerprint: demandFingerprint(demands),
      demands
    };
    await mkdir(path.dirname(output), { recursive: true });
    await writeFileAtomically(output, JSON.stringify(document, null, 2) + '\n');
    console.log('[assets:requirements]', output, demands.length, document.demandFingerprint);
  }
);
