import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { refreshHomepageBaseline } from '../../scripts/data/homepage-history';
import { selectAssetPin } from '../../scripts/upstream-candidate';
import type { UpstreamLock } from '../../scripts/deployment/lock';
import type { GitCommandRunner } from '../../scripts/deployment/git';
import {
  compareAndUpdateLock,
  parseLsRemoteHead,
  updateUpstreamLockFile as realUpdate
} from '../../scripts/update-upstream-lock';

type Options = NonNullable<Parameters<typeof realUpdate>[1]>;
const passing = async (_root: string, _current: UpstreamLock, candidate: UpstreamLock) => ({
  hsrAssets: candidate.hsrAssets,
  homepage: 'data/homepage/fixture.json',
  baselineContents: '{}'
});
const updateUpstreamLockFile = (
  root: string,
  runner?: GitCommandRunner,
  writer?: Options['writer']
) => realUpdate(root, { runner, writer, evaluate: passing });

const turnOld = '1'.repeat(40);
const turnNew = '2'.repeat(40);
const assetsOld = 'a'.repeat(40);
const assetsNew = 'b'.repeat(40);
const valid = {
  schemaVersion: 2,
  turnBasedGameData: {
    repository: 'https://github.com/DimbreathBot/TurnBasedGameData.git',
    commit: turnOld
  },
  hsrAssets: {
    repository: 'https://github.com/Oereor/HSR-Assets.git',
    commit: assetsOld
  }
};
const temporaryDirectories: string[] = [];

async function fixture(lock: unknown = valid): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hsr-upstream-update-'));
  temporaryDirectories.push(root);
  await writeFile(path.join(root, 'upstream.lock.json'), `${JSON.stringify(lock, null, 2)}\n`);
  return root;
}

function runner(turnSha = turnOld, assetsSha = assetsOld): GitCommandRunner {
  return async (args) => {
    const repository = args[1];
    if (repository === valid.turnBasedGameData.repository) return `${turnSha}\tHEAD`;
    if (repository === valid.hsrAssets.repository) return `${assetsSha}\tHEAD`;
    throw new Error(`unexpected repository: ${repository}`);
  };
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true }))
  );
});

describe('upstream lock updater', () => {
  it.each([
    { latestPasses: true, pinnedPasses: false, selected: assetsNew, expectedCalls: [assetsNew] },
    {
      latestPasses: false,
      pinnedPasses: true,
      selected: assetsOld,
      expectedCalls: [assetsNew, assetsOld]
    },
    {
      latestPasses: false,
      pinnedPasses: false,
      selected: undefined,
      expectedCalls: [assetsNew, assetsOld]
    }
  ])(
    'publishes only a covered pair ($latestPasses, $pinnedPasses)',
    async ({ latestPasses, pinnedPasses, selected, expectedCalls }) => {
      const root = await fixture();
      const file = path.join(root, 'upstream.lock.json');
      const calls: string[] = [];
      const update = realUpdate(root, {
        runner: runner(turnNew, assetsNew),
        evaluate: async (directory, current, candidate) => ({
          ...(await passing(directory, current, candidate)),
          hsrAssets: await selectAssetPin(
            current.hsrAssets,
            candidate.hsrAssets,
            async (pin, kind) => {
              calls.push(pin.commit);
              return kind === 'candidate' ? latestPasses : pinnedPasses;
            }
          )
        })
      });
      if (selected) {
        const result = await update;
        expect(result.lock.hsrAssets.commit).toBe(selected);
        expect(result.updates[1]).toMatchObject({ latestSha: assetsNew, selectedSha: selected });
        expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(result.lock);
      } else {
        await expect(update).rejects.toThrow(/No compatible asset snapshot/);
        expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(valid);
        await expect(stat(path.join(root, 'data/homepage'))).rejects.toMatchObject({
          code: 'ENOENT'
        });
      }
      expect(calls).toEqual(expectedCalls);
    }
  );

  it('propagates an archive integrity error without reopening the older snapshot', async () => {
    const current = valid.hsrAssets;
    const attempted: string[] = [];
    await expect(
      selectAssetPin(current, { ...current, commit: assetsNew }, async (pin) => {
        attempted.push(pin.commit);
        throw new Error('archive hash mismatch');
      })
    ).rejects.toThrow('archive hash mismatch');
    expect(attempted).toEqual([assetsNew]);
  });

  it('keeps the lock unchanged if homepage history cannot be established', async () => {
    const root = await fixture();
    const writes: string[] = [];
    await expect(
      realUpdate(root, {
        runner: runner(turnNew),
        writer: async (file) => {
          writes.push(file);
        },
        evaluate: async () => {
          throw new Error('baseline unavailable');
        }
      })
    ).rejects.toThrow(/baseline unavailable/);
    expect(writes).toEqual([]);
    expect(JSON.parse(await readFile(path.join(root, 'upstream.lock.json'), 'utf8'))).toEqual(
      valid
    );
  });
  it('does not publish a baseline or the lock for an unverified upstream head', async () => {
    const root = await fixture();
    const lockPath = path.join(root, 'upstream.lock.json');
    const before = await readFile(lockPath, 'utf8');
    await expect(
      realUpdate(root, {
        runner: runner(turnNew),
        evaluate: async (directory, current, candidate) => {
          await refreshHomepageBaseline(
            directory,
            candidate.turnBasedGameData,
            {
              commit: async (sha) => ({
                sha,
                subject: sha === turnNew ? 'Update README' : 'OSPRODWin4.7.0',
                parent: sha === turnNew ? turnOld : null
              }),
              table: async () => {
                throw new Error('Must verify history before reading baseline tables');
              }
            },
            false
          );
          return passing(directory, current, candidate);
        }
      })
    ).rejects.toThrow(/missing metadata-only version evidence/);
    expect(await readFile(lockPath, 'utf8')).toBe(before);
    await expect(stat(path.join(root, 'data/homepage'))).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('does not write when both upstreams are unchanged', async () => {
    const root = await fixture();
    const writes: string[] = [];
    const result = await updateUpstreamLockFile(root, runner(), async (file) => {
      writes.push(file);
    });
    expect(result.changed).toBe(false);
    expect(result.updates.every((entry) => !entry.changed)).toBe(true);
    expect(writes).toEqual([]);
  });

  it.each([
    ['TurnBasedGameData only', turnNew, assetsOld, [true, false]],
    ['HSR-Assets only', turnOld, assetsNew, [false, true]],
    ['both upstreams', turnNew, assetsNew, [true, true]]
  ] as const)('updates %s', async (_, turnSha, assetsSha, expectedChanges) => {
    const root = await fixture();
    const result = await updateUpstreamLockFile(root, runner(turnSha, assetsSha));
    expect(result.changed).toBe(true);
    expect(result.updates.map((entry) => entry.changed)).toEqual(expectedChanges);
    expect(JSON.parse(await readFile(path.join(root, 'upstream.lock.json'), 'utf8'))).toEqual(
      result.lock
    );
  });

  it('preserves schema, field order, two-space indentation and trailing newline', async () => {
    const root = await fixture();
    await updateUpstreamLockFile(root, runner(turnNew, assetsOld));
    const text = await readFile(path.join(root, 'upstream.lock.json'), 'utf8');
    expect(text).toBe(
      `${JSON.stringify(
        {
          schemaVersion: 2,
          turnBasedGameData: { ...valid.turnBasedGameData, commit: turnNew },
          hsrAssets: valid.hsrAssets
        },
        null,
        2
      )}\n`
    );
  });

  it.each([
    ['malformed lock', { ...valid, schemaVersion: 99 }],
    [
      'wrong repository',
      { ...valid, turnBasedGameData: { ...valid.turnBasedGameData, repository: 'wrong' } }
    ],
    ['incomplete SHA', { ...valid, hsrAssets: { ...valid.hsrAssets, commit: 'abc' } }]
  ])('rejects %s before querying', async (_, lock) => {
    const root = await fixture(lock);
    let queried = false;
    await expect(
      updateUpstreamLockFile(root, async () => {
        queried = true;
        return '';
      })
    ).rejects.toThrow(/lock 无效/);
    expect(queried).toBe(false);
  });

  it('rejects invalid JSON before querying', async () => {
    const root = await fixture();
    await writeFile(path.join(root, 'upstream.lock.json'), '{');
    await expect(updateUpstreamLockFile(root, runner())).rejects.toThrow(/无法读取/);
  });

  it('does not write when a query fails after another query succeeds', async () => {
    const root = await fixture();
    const writes: string[] = [];
    await expect(
      updateUpstreamLockFile(
        root,
        async (args) => {
          if (args[1] === valid.turnBasedGameData.repository) return `${turnNew}\tHEAD`;
          throw new Error('network unavailable');
        },
        async (file) => {
          writes.push(file);
        }
      )
    ).rejects.toThrow(/network unavailable/);
    expect(writes).toEqual([]);
  });

  it.each([
    '',
    'not-a-sha\tHEAD',
    `${turnNew}\trefs/heads/main`,
    `${turnNew}\tHEAD\n${assetsNew}\tHEAD`
  ])('rejects invalid ls-remote output %j', (output) => {
    expect(() => parseLsRemoteHead(output)).toThrow(/ls-remote/);
  });

  it('normalizes valid uppercase SHAs', () => {
    expect(parseLsRemoteHead(`${assetsNew.toUpperCase()}\tHEAD`)).toBe(assetsNew);
  });

  it('rejects invalid injected latest SHAs', () => {
    expect(() =>
      compareAndUpdateLock(valid, { turnBasedGameData: 'HEAD', hsrAssets: assetsOld })
    ).toThrow(/最新 SHA 无效/);
  });
});
