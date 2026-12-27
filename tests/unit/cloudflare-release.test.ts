import { describe, expect, it, vi } from 'vitest';
import {
  assertConsistentBaseline,
  publishPair
} from '../../scripts/deployment/cloudflare-release.js';

const commit = 'a'.repeat(40);
const previousCommit = 'b'.repeat(40);
const release = { commit, tag: 'gh-42-1' };
const previous = {
  player: { id: 'old-player', commit: previousCommit },
  static: { id: 'old-static', commit: previousCommit }
};
type Worker = keyof typeof previous;

function fixture() {
  const active = structuredClone(previous);
  const operations: Parameters<typeof publishPair>[2] = {
    current: vi.fn(async (worker: Worker) => active[worker]),
    deploy: vi.fn(async (worker: Worker) => {
      active[worker] = { id: 'new-' + worker, ...release };
    }),
    rollback: vi.fn(async (worker: Worker) => {
      active[worker] = previous[worker];
    }),
    smoke: vi.fn(async () => {}),
    record: vi.fn(async () => {})
  };
  return { active, operations };
}

describe('Cloudflare version pair', () => {
  it('publishes Player before Static and records the verified version pair', async () => {
    const { active, operations } = fixture();
    await publishPair(previous, release, operations);
    expect(operations.deploy).toHaveBeenNthCalledWith(1, 'player');
    expect(operations.deploy).toHaveBeenNthCalledWith(2, 'static');
    expect(operations.smoke).toHaveBeenCalledExactlyOnceWith(false);
    expect(operations.record).toHaveBeenLastCalledWith('Verified release', {
      ...release,
      versions: active
    });
  });

  it('restores Player when Static deploy fails before changing its active version', async () => {
    const { active, operations } = fixture();
    const deploy = operations.deploy;
    operations.deploy = async (worker) => {
      if (worker === 'static') throw new Error('upload failed');
      await deploy(worker);
    };
    await expect(publishPair(previous, release, operations)).rejects.toThrow('upload failed');
    expect(operations.rollback).toHaveBeenCalledExactlyOnceWith('player', previous.player.id);
    expect(operations.smoke).toHaveBeenCalledExactlyOnceWith(true);
    expect(active).toEqual(previous);
  });

  it('restores both versions after a failure reported after activation', async () => {
    const { active, operations } = fixture();
    const deploy = operations.deploy;
    operations.deploy = async (worker) => {
      await deploy(worker);
      if (worker === 'static') throw new Error('trigger update failed');
    };
    await expect(publishPair(previous, release, operations)).rejects.toThrow(
      'trigger update failed'
    );
    expect(operations.rollback).toHaveBeenNthCalledWith(1, 'static', previous.static.id);
    expect(operations.rollback).toHaveBeenNthCalledWith(2, 'player', previous.player.id);
    expect(active).toEqual(previous);
  });

  it('fails the release after restoring both versions on a smoke failure', async () => {
    const { active, operations } = fixture();
    operations.smoke = vi.fn(async (rollback) => {
      if (!rollback) throw new Error('route smoke failed');
    });
    await expect(publishPair(previous, release, operations)).rejects.toThrow('route smoke failed');
    expect(operations.smoke).toHaveBeenNthCalledWith(1, false);
    expect(operations.smoke).toHaveBeenNthCalledWith(2, true);
    expect(active).toEqual(previous);
  });

  it('attempts Player recovery when Static rollback fails and reports the surviving pair', async () => {
    const { active, operations } = fixture();
    const rollback = operations.rollback;
    operations.rollback = vi.fn(async (worker, id) => {
      if (worker === 'static') throw new Error('rollback failed');
      await rollback(worker, id);
    });
    operations.smoke = async () => {
      throw new Error('route smoke failed');
    };
    await expect(publishPair(previous, release, operations)).rejects.toThrow('recovery failed');
    expect(operations.rollback).toHaveBeenCalledWith('player', previous.player.id);
    expect(operations.record).toHaveBeenCalledWith(
      'Active versions after recovery attempt',
      active
    );
    expect(operations.record).toHaveBeenLastCalledWith(
      'Recovery incomplete',
      expect.arrayContaining([expect.stringContaining('rollback failed')])
    );
  });

  it('leaves an external deployment in place during recovery', async () => {
    const { active, operations } = fixture();
    operations.smoke = async () => {
      active.static = { id: 'external-static', commit: 'c'.repeat(40) };
      throw new Error('route smoke failed');
    };
    await expect(publishPair(previous, release, operations)).rejects.toThrow('recovery failed');
    expect(operations.rollback).toHaveBeenCalledExactlyOnceWith('player', previous.player.id);
    expect(active.static.id).toBe('external-static');
  });

  it('rejects a mixed baseline and a change after the snapshot', async () => {
    const { active, operations } = fixture();
    expect(() =>
      assertConsistentBaseline({ ...previous, static: { id: 'mixed', commit } })
    ).toThrow('different commit SHAs');
    active.static = { id: 'updated-static', commit: previousCommit };
    await expect(publishPair(previous, release, operations)).rejects.toThrow(
      'static active version changed'
    );
    expect(operations.deploy).not.toHaveBeenCalled();
    expect(operations.rollback).not.toHaveBeenCalled();
  });
});
