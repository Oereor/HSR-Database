import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { demandFingerprint } from './assets/requirements.js';
import { assetManifestPath } from './assets/paths.js';
import { auditRoot, assertInsideSite, generatedRoot } from './data/paths.js';
import {
  assertDataManifest,
  computeDataRevision,
  validateGeneratedArtifacts
} from './data/generated-artifacts.js';
import { publishGeneratedTrees } from './data/sync.js';
import { buildEnvironment } from './deployment/asset-env.js';
import { prepareFormalBuild, readBuildManifest } from './deployment/formal-preparation.js';
import { runGit } from './deployment/git.js';
import { LOCK_FILE, readUpstreamLock } from './deployment/lock.js';
import { siteRoot } from './deployment/prepare.js';
import { runPnpm } from './deployment/run-pnpm.js';
import { writeFileAtomically } from './deployment/write-file.js';
import { validateCandidateAssets, withCandidateData } from './upstream-candidate.js';
import { matchingReceipt, receiptInput, type ValidationReceipt } from './upstream-receipt.js';
import { compareAndUpdateLock, queryUpstreamHeads } from './update-upstream-lock.js';

const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';

async function cleanTree(root: string): Promise<string | undefined> {
  const safe = ['-c', 'safe.directory=' + root.replaceAll('\\', '/')];
  const status = await runGit([...safe, 'status', '--porcelain=v1', '--untracked-files=all'], root);
  if (status.trim()) return undefined;
  return (await runGit([...safe, 'rev-parse', 'HEAD^{tree}'], root)).trim();
}

async function readOptional(file: string): Promise<string | undefined> {
  return readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  });
}

async function persist(file: string, contents: string) {
  assertInsideSite(file);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFileAtomically(file, contents);
}

async function readReceipt(file: string | undefined): Promise<unknown> {
  if (!file) return undefined;
  try {
    return JSON.parse((await readOptional(file)) ?? 'null');
  } catch (error) {
    console.warn('[upstream] Previous verification summary unavailable:', String(error));
    return undefined;
  }
}

type MaintenanceOptions = { locked?: boolean; force?: boolean; prior?: string };

export async function runUpstreamMaintenance(options: MaintenanceOptions, env = process.env) {
  await mkdir(auditRoot, { recursive: true });
  const writer = path.join(auditRoot, 'upstream-maintenance.lock');
  await writeFile(writer, String(process.pid), { flag: 'wx' });
  try {
    await maintain(options, env);
  } finally {
    await rm(writer, { force: true });
  }
}

async function maintain({ locked, force, prior }: MaintenanceOptions, env = process.env) {
  const lock = await readUpstreamLock(siteRoot);
  const heads = locked
    ? { turnBasedGameData: lock.turnBasedGameData.commit, hsrAssets: lock.hsrAssets.commit }
    : await queryUpstreamHeads(siteRoot, lock, undefined, env);
  const candidate = compareAndUpdateLock(lock, heads).lock;
  const tree = await cleanTree(siteRoot);
  if (!tree && !locked) throw new Error('Upstream maintenance needs a clean website checkout');
  const input = tree && receiptInput(tree, lock, heads, env);
  const summaryFile = path.join(auditRoot, 'upstream-validation.json');
  await rm(summaryFile, { force: true });
  const hasProducts = Boolean(
    (await readOptional(path.join(generatedRoot, 'manifest.json'))) ??
    (await readOptional(assetManifestPath))
  );
  const previous =
    !locked && !force && !hasProducts && env.GITHUB_ACTIONS === 'true'
      ? await readReceipt(prior)
      : undefined;
  if (matchingReceipt(previous, input, lock)) {
    console.log(
      '[upstream] Unchanged inputs match a successful full verification.',
      json({
        heads,
        selected: previous.selected,
        dataRevision: previous.dataRevision,
        rejectedAsset: previous.rejectedAsset
      })
    );
    return;
  }

  console.log('[upstream] Running verification.', json({ heads, locked, force }));
  await runPnpm(['messages:compile'], buildEnvironment(env));
  await withCandidateData(
    candidate,
    { env, signatures: locked ? 'offline' : 'refresh' },
    async (staged) => {
      const asset = await validateCandidateAssets(lock, candidate, staged, env);
      const selected = { ...candidate, hsrAssets: asset.pin };
      const signature = staged.signature;
      const rejectedAsset =
        asset.pin.commit === heads.hsrAssets
          ? undefined
          : {
              commit: heads.hsrAssets,
              missing: JSON.parse(
                await readFile(path.join(auditRoot, 'asset-coverage-candidate.json'), 'utf8')
              ).missing.length as number
            };
      await persist(
        path.join(auditRoot, 'signature-update.json'),
        json({
          added: signature?.added ?? [],
          warnings: signature?.warnings ?? []
        })
      );
      const files = {
        [LOCK_FILE]: json(selected),
        [staged.homepage]: staged.baselineContents,
        'data/search/character-official-names.generated.json': staged.official,
        'data/search/character-player-aliases.json': staged.aliases,
        'data/signature-light-cones/profile.json': staged.signatureContents
      };
      const changes = [];
      for (const [relative, next] of Object.entries(files)) {
        const file = path.join(siteRoot, relative);
        const original = await readOptional(file);
        if (original !== next) changes.push({ file, original, next });
      }
      console.log(
        '[upstream] Selected lock and proposed changes.',
        json({
          selected,
          changed: changes.map(({ file }) => path.relative(siteRoot, file)),
          rejectedAsset
        })
      );

      // Reuse is confined to this invocation and the exact clean source trees.
      const dataTree = !force
        ? await cleanTree(staged.data.root).catch(() => undefined)
        : undefined;
      const canReuse =
        !force &&
        tree &&
        dataTree &&
        tree === (await cleanTree(siteRoot)) &&
        (!locked || changes.length === 0);
      const written: typeof changes = [];
      try {
        if (!locked) {
          for (const change of changes) {
            if ((await readOptional(change.file)) !== change.original)
              throw new Error(
                'Maintained file changed during candidate validation: ' + change.file
              );
            await persist(change.file, change.next);
            written.push(change);
          }
        }
        let reused = false;
        if (canReuse && dataTree === (await cleanTree(staged.data.root))) {
          try {
            const manifest: unknown = JSON.parse(
              await readFile(path.join(staged.roots.generated, 'manifest.json'), 'utf8')
            );
            assertDataManifest(manifest);
            if (
              manifest.dataRevision !== staged.manifest.dataRevision ||
              computeDataRevision(manifest) !== staged.manifest.dataRevision ||
              manifest.sourceCommit !== selected.turnBasedGameData.commit
            )
              throw new Error('Candidate manifest identity changed');
            for (const [relative, contents] of Object.entries(files))
              if ((await readOptional(path.join(siteRoot, relative))) !== contents)
                throw new Error('Final generation input changed: ' + relative);
            await validateGeneratedArtifacts(manifest, staged.roots);
            await publishGeneratedTrees(staged.roots.generated, staged.roots.staticGenerated);
            reused = true;
          } catch (error) {
            console.warn('[upstream] Candidate reuse unavailable; regenerating.', String(error));
          }
        }
        console.log('[upstream] Candidate data reused:', reused);
        await prepareFormalBuild({
          env: { ...env, HSR_DATA_ROOT: staged.data.root, HSR_ASSET_ROOT: asset.source.root },
          readLock: async () => selected,
          prepareAssets: async () => asset.source,
          messagesPrepared: true,
          forceData: !reused,
          candidateAssets: reused
            ? {
                commit: asset.pin.commit,
                archiveDigest: asset.archiveDigest,
                demandDigest: asset.demandDigest,
                dataRevision: staged.manifest.dataRevision,
                demands: staged.demands,
                coverage: asset.coverage
              }
            : undefined
        });
        if (
          !locked &&
          !changes.length &&
          signature?.complete &&
          input &&
          tree === (await cleanTree(siteRoot))
        ) {
          const manifest = await readBuildManifest();
          const receipt: ValidationReceipt = {
            schemaVersion: 1,
            verifiedAt: new Date().toISOString(),
            input,
            dataRevision: manifest.dataRevision,
            demandDigest: demandFingerprint(staged.demands),
            covered: asset.coverage.covered.length,
            excluded: asset.coverage.excluded.length,
            selected,
            rejectedAsset
          };
          await persist(summaryFile, json(receipt));
        }
      } catch (error) {
        const restored = await Promise.allSettled(
          written.map(async (change) => {
            if ((await readOptional(change.file)) !== change.next)
              throw new Error('Cannot restore concurrently changed file: ' + change.file);
            if (change.original === undefined) await rm(change.file);
            else await persist(change.file, change.original);
          })
        );
        const rollbackErrors = restored.flatMap((result) =>
          result.status === 'rejected' ? [result.reason] : []
        );
        if (rollbackErrors.length)
          throw new AggregateError(
            [error, ...rollbackErrors],
            'Upstream maintenance rollback was incomplete',
            { cause: error }
          );
        throw error;
      }
    }
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((argument) => argument !== '--'),
    options: {
      locked: { type: 'boolean' },
      force: { type: 'boolean' },
      'prior-receipt': { type: 'string' }
    }
  });
  await runUpstreamMaintenance({
    locked: values.locked,
    force: values.force,
    prior: values['prior-receipt']
  });
}
