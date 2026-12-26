import { describe, expect, it, vi } from 'vitest';
import type { UpstreamLock, UpstreamPin } from '../../scripts/deployment/lock';
import { selectAssetPin } from '../../scripts/upstream-candidate';
import {
  candidateLock,
  parseLsRemoteHead,
  queryUpstreamHeads
} from '../../scripts/update-upstream-lock';

const data = 'a'.repeat(40);
const assets = 'b'.repeat(40);
const newer = 'c'.repeat(40);
const lock: UpstreamLock = {
  schemaVersion: 2,
  turnBasedGameData: {
    repository: 'https://github.com/DimbreathBot/TurnBasedGameData.git',
    commit: data
  },
  hsrAssets: { repository: 'https://github.com/Oereor/HSR-Assets.git', commit: assets }
};

describe('upstream head selection', () => {
  it('reads both remote heads and preserves a lock when neither pin advances', async () => {
    const run = vi.fn(
      async (args: string[]) =>
        (args[1] === lock.turnBasedGameData.repository ? data : assets) + '\tHEAD'
    );
    const heads = await queryUpstreamHeads('.', lock, run);
    expect(candidateLock(lock, heads)).toEqual(lock);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('rejects a failed private lookup without interpreting it as unchanged', async () => {
    const error = new Error('authentication failed');
    await expect(
      queryUpstreamHeads('.', lock, async (args) => {
        if (args[1] === lock.hsrAssets.repository) throw error;
        return data + '\tHEAD';
      })
    ).rejects.toBe(error);
  });

  it.each(['', 'HEAD', 'deadbeef\tHEAD', assets + '\trefs/heads/main'])(
    'rejects malformed output %j',
    (output) => {
      expect(() => parseLsRemoteHead(output)).toThrow(/ls-remote/);
    }
  );

  it('normalizes complete SHAs and rejects invalid injected heads', () => {
    expect(parseLsRemoteHead(newer.toUpperCase() + '\tHEAD')).toBe(newer);
    expect(
      candidateLock(lock, { turnBasedGameData: newer.toUpperCase(), hsrAssets: assets })
        .turnBasedGameData.commit
    ).toBe(newer);
    expect(() => candidateLock(lock, { turnBasedGameData: 'HEAD', hsrAssets: assets })).toThrow(
      /SHA/
    );
  });
});

describe('asset candidate coverage', () => {
  const candidate = { ...lock.hsrAssets, commit: newer };

  it('accepts the covered latest candidate before opening the old snapshot', async () => {
    const check = vi.fn(async () => true);
    await expect(selectAssetPin(lock.hsrAssets, candidate, check)).resolves.toEqual(candidate);
    expect(check).toHaveBeenCalledExactlyOnceWith(candidate, 'candidate');
  });

  it('falls back to the current asset pin only after a required coverage gap', async () => {
    const check = vi.fn(
      async (_pin: UpstreamPin, kind: 'candidate' | 'locked') => kind === 'locked'
    );
    await expect(selectAssetPin(lock.hsrAssets, candidate, check)).resolves.toEqual(lock.hsrAssets);
    expect(check.mock.calls).toEqual([
      [candidate, 'candidate'],
      [lock.hsrAssets, 'locked']
    ]);
  });

  it('fails if both snapshots lack coverage', async () => {
    await expect(selectAssetPin(lock.hsrAssets, candidate, async () => false)).rejects.toThrow(
      /No compatible asset snapshot/
    );
  });

  it('propagates corruption without trying the older snapshot', async () => {
    const error = new Error('archive hash mismatch');
    const check = vi.fn(async () => {
      throw error;
    });
    await expect(selectAssetPin(lock.hsrAssets, candidate, check)).rejects.toBe(error);
    expect(check).toHaveBeenCalledTimes(1);
  });
});
