import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EdgeSmokeError } from '../../scripts/deployment/cloudflare-edge-smoke.js';
import {
  assertConsistentBaseline,
  previewDeployment,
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
type DeploymentState = Parameters<typeof publishPair>[0];

function fixture(baseline: DeploymentState = previous) {
  const active = structuredClone(baseline);
  const operations: Parameters<typeof publishPair>[2] = {
    current: vi.fn(async (worker: Worker) => active[worker]),
    deploy: vi.fn(async (worker: Worker) => {
      active[worker] = { id: 'new-' + worker, ...release };
    }),
    rollback: vi.fn(async (worker: Worker) => {
      active[worker] = baseline[worker];
    }),
    smoke: vi.fn(async () => {}),
    record: vi.fn(async () => {})
  };
  return { active, operations };
}

describe('Cloudflare version pair', () => {
  it.each(['preview', 'production'] as const)(
    'publishes Player before Static and records the verified version pair for %s',
    async (target) => {
      const { active, operations } = fixture();
      await publishPair(previous, release, operations, target);
      expect(operations.deploy).toHaveBeenNthCalledWith(1, 'player');
      expect(operations.deploy).toHaveBeenNthCalledWith(2, 'static');
      expect(operations.smoke).toHaveBeenCalledExactlyOnceWith(false, expect.any(Object));
      expect(operations.record).toHaveBeenLastCalledWith('Verified release', {
        ...release,
        versions: active
      });
    }
  );

  it('restores Player when Static deploy fails before changing its active version', async () => {
    const { active, operations } = fixture();
    const deploy = operations.deploy;
    operations.deploy = async (worker) => {
      if (worker === 'static') throw new Error('upload failed');
      await deploy(worker);
    };
    await expect(publishPair(previous, release, operations)).rejects.toThrow('upload failed');
    expect(operations.rollback).toHaveBeenCalledExactlyOnceWith('player', previous.player.id);
    expect(operations.smoke).toHaveBeenCalledExactlyOnceWith(true, expect.any(Object));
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
    expect(operations.smoke).toHaveBeenNthCalledWith(1, false, expect.any(Object));
    expect(operations.smoke).toHaveBeenNthCalledWith(2, true, expect.any(Object));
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
    expect(active.static?.id).toBe('external-static');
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

describe('Preview bootstrap', () => {
  it.each([
    { player: null, static: null },
    { player: null, static: previous.static },
    { player: previous.player, static: null }
  ])('publishes Static before Player from $static / $player', async (baseline) => {
    const { active, operations } = fixture(baseline);
    await publishPair(baseline, release, operations, 'preview');
    expect(operations.deploy).toHaveBeenNthCalledWith(1, 'static');
    expect(operations.deploy).toHaveBeenNthCalledWith(2, 'player');
    expect(operations.rollback).not.toHaveBeenCalled();
    expect(operations.smoke).toHaveBeenCalledExactlyOnceWith(false, expect.any(Object));
    expect(operations.record).toHaveBeenLastCalledWith('Verified release', {
      ...release,
      versions: active
    });
  });

  it('keeps Static available after Player upload fails and resumes from the observed state', async () => {
    const baseline = { player: null, static: null };
    const { operations, active } = fixture(baseline);
    const deploy = operations.deploy;
    operations.deploy = async (worker) => {
      if (worker === 'player') throw new Error('Player upload refused');
      await deploy(worker);
    };

    await expect(publishPair(baseline, release, operations, 'preview')).rejects.toThrow(
      'Player upload refused'
    );
    expect(active).toEqual({ player: null, static: { id: 'new-static', ...release } });
    expect(operations.rollback).not.toHaveBeenCalled();
    expect(operations.record).toHaveBeenLastCalledWith('Preview bootstrap incomplete', {
      active,
      recovery: expect.stringContaining('Workers were preserved')
    });

    const resumed = fixture(active);
    await publishPair(active, release, resumed.operations, 'preview');
    expect(resumed.operations.deploy).toHaveBeenNthCalledWith(1, 'static');
    expect(resumed.operations.deploy).toHaveBeenNthCalledWith(2, 'player');
  });

  it('stops before Player deployment if the Static Custom Domain operation fails', async () => {
    const baseline = { player: null, static: null };
    const { operations, active } = fixture(baseline);
    const deploy = operations.deploy;
    operations.deploy = vi.fn(async (worker: Worker) => {
      await deploy(worker);
      throw new Error('Custom Domain update failed');
    });
    await expect(publishPair(baseline, release, operations, 'preview')).rejects.toThrow(
      'Custom Domain update failed'
    );
    expect(operations.deploy).toHaveBeenCalledExactlyOnceWith('static');
    expect(operations.rollback).not.toHaveBeenCalled();
    expect(active).toEqual({ player: null, static: { id: 'new-static', ...release } });
  });

  it('preserves both new Workers when the first remote smoke fails', async () => {
    const baseline = { player: null, static: null };
    const { operations, active } = fixture(baseline);
    operations.smoke = vi.fn(async () => {
      throw new Error('route smoke failed');
    });
    await expect(publishPair(baseline, release, operations, 'preview')).rejects.toThrow(
      'route smoke failed'
    );
    expect(operations.rollback).not.toHaveBeenCalled();
    expect(operations.smoke).toHaveBeenCalledExactlyOnceWith(false, expect.any(Object));
    expect(active).toEqual({
      player: { id: 'new-player', ...release },
      static: { id: 'new-static', ...release }
    });
  });

  it('requires both Workers to be present in Production', async () => {
    const baseline = { player: null, static: previous.static };
    const { operations } = fixture(baseline);
    await expect(publishPair(baseline, release, operations, 'production')).rejects.toThrow(
      'Production requires two active Worker versions'
    );
    expect(operations.deploy).not.toHaveBeenCalled();
  });

  it('stops bootstrap if a missing Worker appears after the snapshot', async () => {
    const baseline = { player: null, static: previous.static };
    const { operations, active } = fixture(baseline);
    active.player = previous.player;
    await expect(publishPair(baseline, release, operations, 'preview')).rejects.toThrow(
      'player active version changed'
    );
    expect(operations.deploy).not.toHaveBeenCalled();
    expect(operations.rollback).not.toHaveBeenCalled();
  });
});

describe('Cloudflare remote verification deadline', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  });

  afterEach(() => vi.useRealTimers());

  it('exhausts the publish budget, then gives rollback a fresh propagation window', async () => {
    const { active, operations } = fixture();
    const rollbackAttempts: number[] = [];
    operations.smoke = vi.fn(async (rollback, budget) => {
      if (!rollback) throw new EdgeSmokeError('missing immutable file (HTTP 404)', true);
      rollbackAttempts.push(budget.remainingMs());
      if (rollbackAttempts.length === 1) throw new EdgeSmokeError('stale rollback SHA', true);
    });
    const result = expect(publishPair(previous, release, operations)).rejects.toThrow(
      /publish edge smoke exceeded its 120s deadline.*missing immutable file/
    );

    await vi.advanceTimersByTimeAsync(119_999);
    expect(operations.rollback).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    await result;

    expect(rollbackAttempts).toEqual([120_000, 118_000]);
    expect(operations.deploy).toHaveBeenCalledTimes(2);
    expect(operations.rollback).toHaveBeenCalledTimes(2);
    expect(operations.record).toHaveBeenLastCalledWith(
      'Previous version pair restored and smoke tested',
      previous
    );
    expect(active).toEqual(previous);
  });

  it('aborts an in-flight check at the deadline and reports an incomplete recovery', async () => {
    const { operations, active } = fixture();
    const phases: boolean[] = [];
    operations.smoke = vi.fn((rollback, { signal }) => {
      phases.push(rollback);
      return new Promise<void>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    });
    const result = expect(publishPair(previous, release, operations)).rejects.toThrow(
      'recovery failed'
    );

    await vi.advanceTimersByTimeAsync(120_000);
    expect(phases).toEqual([false, true]);
    await vi.advanceTimersByTimeAsync(120_000);
    await result;

    expect(operations.record).toHaveBeenLastCalledWith('Recovery incomplete', [
      expect.stringContaining('rollback edge smoke exceeded its 120s deadline')
    ]);
    expect(active).toEqual(previous);
    expect(phases).toEqual([false, true]);
  });

  it('stops retrying and leaves an external version in place if it appears during backoff', async () => {
    const { active, operations } = fixture();
    operations.smoke = vi.fn(async () => {
      throw new EdgeSmokeError('stale version', true);
    });
    const result = expect(publishPair(previous, release, operations)).rejects.toThrow(
      'recovery failed'
    );
    await vi.advanceTimersByTimeAsync(1);
    expect(operations.smoke).toHaveBeenCalledTimes(1);
    active.static = { id: 'external-static', commit: 'c'.repeat(40) };
    await vi.runAllTimersAsync();
    await result;

    expect(operations.smoke).toHaveBeenCalledTimes(1);
    expect(operations.rollback).toHaveBeenCalledExactlyOnceWith('player', previous.player.id);
    expect(active.static?.id).toBe('external-static');
    expect(operations.record).toHaveBeenCalledWith(
      'Release failed',
      expect.stringContaining('active version changed')
    );
  });

  it('halts Production before deployment when the old Static SHA is missing', async () => {
    const baseline = { ...previous, static: { id: 'legacy-static' } };
    const { operations } = fixture(baseline);
    await expect(publishPair(baseline, release, operations)).rejects.toThrow(
      /Static Worker version legacy-static has no trusted commit SHA/
    );
    expect(operations.deploy).not.toHaveBeenCalled();
    expect(operations.rollback).not.toHaveBeenCalled();
  });
});

describe('Preview deployment lookup', () => {
  beforeEach(() => {
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'test-account');
    vi.stubEnv('CLOUDFLARE_API_TOKEN', 'test-token');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('recognizes only an explicit missing-Worker response on the deployment endpoint', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ success: false, errors: [{ code: 10007 }] }, { status: 404 })
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(previewDeployment('static')).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      'https://api.cloudflare.com/client/v4/accounts/test-account/workers/scripts/hsr-database-static-preview/deployments',
      expect.objectContaining({ redirect: 'error' })
    );
  });

  it('uses the latest deployment when the Preview Worker exists', async () => {
    const current = { versions: [{ version_id: 'active', percentage: 100 }] };
    const older = { versions: [{ version_id: 'old', percentage: 100 }] };
    vi.stubGlobal('fetch', async () =>
      Response.json({ success: true, result: { deployments: [current, older] } })
    );
    await expect(previewDeployment('player')).resolves.toEqual(current);
  });

  it.each([
    [401, [10007]],
    [403, [10000]],
    [404, [7003]],
    [404, [10007, 10000]],
    [503, [10007]]
  ] as const)('rejects API errors for HTTP %d with codes %j', async (status, codes) => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ success: false, errors: codes.map((code) => ({ code })) }, { status })
    );
    await expect(previewDeployment('player')).rejects.toThrow(`HTTP ${status}`);
  });

  it('propagates network failures', async () => {
    const failure = new Error('connection reset');
    vi.stubGlobal('fetch', async () => {
      throw failure;
    });
    await expect(previewDeployment('player')).rejects.toBe(failure);
  });

  it('rejects a malformed 404 and a successful lookup without a deployment', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('<html>missing</html>', { status: 404 }))
      .mockResolvedValueOnce(Response.json({ success: true, result: { deployments: [] } }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(previewDeployment('player')).rejects.toThrow('invalid JSON (HTTP 404)');
    await expect(previewDeployment('player')).rejects.toThrow('has no active deployment');
  });
});
