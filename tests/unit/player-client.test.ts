import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PlayerApiError,
  createPlayerProfileClient,
  normalizePlayerUid
} from '../../src/lib/player/client';
import type { PlayerProfile } from '../../src/lib/player/contract';
import { createComputeClient } from '../../src/lib/player/compute-client';
import type { PlayerComputeRequest } from '../../src/lib/player/compute-protocol';

const profile: PlayerProfile = {
  uid: '100000001',
  nickname: 'Synthetic Player',
  level: 70,
  worldLevel: 6,
  avatar: null,
  signature: '',
  characterCount: null,
  lightConeCount: 0,
  achievementCount: 888,
  characters: []
};

const playerResponse = () => Response.json(profile);
const compute = async (_uid: string, _format: string | null, bytes: ArrayBuffer) =>
  JSON.parse(new TextDecoder().decode(bytes)) as PlayerProfile;

describe('browser Player client', () => {
  it('normalizes numeric UIDs without imposing a fixed length', () => {
    expect(normalizePlayerUid(' 123 ')).toBe('123');
    expect(normalizePlayerUid('')).toBeNull();
    expect(normalizePlayerUid('12a3')).toBeNull();
  });

  it('requests the canonical same-origin endpoint and returns the shared DTO', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(playerResponse());
    const client = createPlayerProfileClient({ fetchImpl, compute });

    await expect(client.fetchPlayerProfile('100000001')).resolves.toEqual(profile);
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/player/?uid=100000001');
    expect(fetchImpl.mock.calls[0][1]).toMatchObject({ method: 'GET' });
  });

  it('parses typed BFF errors including Retry-After metadata', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json(
          { error: { code: 'RATE_LIMITED', retryable: true, retryAfterSeconds: 17 } },
          { status: 429 }
        )
      );
    const client = createPlayerProfileClient({ fetchImpl, compute });

    const error = await client.fetchPlayerProfile('100000429').catch((value) => value);
    expect(error).toBeInstanceOf(PlayerApiError);
    expect(error).toMatchObject({
      code: 'RATE_LIMITED',
      retryable: true,
      retryAfterSeconds: 17
    });
  });

  it.each([
    ['malformed JSON', new Response('{', { status: 503 })],
    ['malformed envelope', Response.json({ message: 'private upstream detail' }, { status: 503 })]
  ])('maps a %s error response to UPSTREAM_INVALID_RESPONSE', async (_label, response) => {
    const client = createPlayerProfileClient({
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValue(response)
    });

    await expect(client.fetchPlayerProfile('100000503')).rejects.toMatchObject({
      code: 'UPSTREAM_INVALID_RESPONSE',
      retryable: true
    });
  });

  it('maps browser network failures without exposing the original exception', async () => {
    const client = createPlayerProfileClient({
      fetchImpl: vi.fn<typeof fetch>().mockRejectedValue(new Error('private DNS detail'))
    });

    await expect(client.fetchPlayerProfile('100000503')).rejects.toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
      retryable: true,
      message: 'UPSTREAM_UNAVAILABLE'
    });
  });

  it('deduplicates in-flight requests and caches successful responses', async () => {
    let resolveResponse!: (response: Response) => void;
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveResponse = resolve;
        })
    );
    const client = createPlayerProfileClient({ fetchImpl, compute });

    const first = client.fetchPlayerProfile('100000001');
    const second = client.fetchPlayerProfile('100000001');
    expect(fetchImpl).toHaveBeenCalledOnce();
    resolveResponse(playerResponse());
    await expect(Promise.all([first, second])).resolves.toEqual([profile, profile]);
    await expect(client.fetchPlayerProfile('100000001')).resolves.toEqual(profile);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it('expires cached profiles after five minutes', async () => {
    let now = 1_000;
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => playerResponse());
    const client = createPlayerProfileClient({ fetchImpl, compute, now: () => now });

    await client.fetchPlayerProfile('100000001');
    now += 5 * 60 * 1_000 - 1;
    await client.fetchPlayerProfile('100000001');
    expect(fetchImpl).toHaveBeenCalledOnce();
    now += 1;
    await client.fetchPlayerProfile('100000001');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('cancels individual subscribers and abandons a flight when its final subscriber leaves', async () => {
    const abandoned = new AbortController();
    const remaining = new AbortController();
    const first = new AbortController();
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async (_, init) => {
        const signal = init!.signal!;
        return new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
      })
      .mockImplementation(async () => playerResponse());
    const client = createPlayerProfileClient({ fetchImpl, compute });
    const a = client.fetchPlayerProfile(profile.uid, first.signal);
    const b = client.fetchPlayerProfile(profile.uid, abandoned.signal);
    first.abort();
    await expect(a).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchImpl.mock.calls[0][1]!.signal!.aborted).toBe(false);
    abandoned.abort();
    await expect(b).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchImpl.mock.calls[0][1]!.signal!.aborted).toBe(true);
    await expect(client.fetchPlayerProfile(profile.uid, remaining.signal)).resolves.toEqual(
      profile
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('Player compute Worker lifecycle', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubWorkers() {
    const workers: TestWorker[] = [];
    class TestWorker extends EventTarget {
      readonly postMessage = vi.fn<(message: PlayerComputeRequest) => void>();
      readonly terminate = vi.fn();

      constructor() {
        super();
        workers.push(this);
      }
    }
    vi.stubGlobal('Worker', TestWorker);
    return workers;
  }

  it('settles aborts even when a failed Worker cannot receive the cancellation', async () => {
    const workers = stubWorkers();
    const compute = createComputeClient();
    const controller = new AbortController();
    const pending = compute(profile.uid, 'enka-v1', new ArrayBuffer(0), controller.signal);
    const [worker] = workers;
    worker.postMessage.mockImplementationOnce(() => {
      throw new Error('Worker stopped');
    });

    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await rejected;
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'cancel', id: 1 });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it.each(['error', 'messageerror'])('restarts the Worker after %s', async (event) => {
    const workers = stubWorkers();
    const compute = createComputeClient();
    const request = () =>
      compute(profile.uid, 'enka-v1', new ArrayBuffer(0), new AbortController().signal);
    const pending = [request(), request()];
    const [worker] = workers;
    worker.dispatchEvent(new Event(event));
    for (const result of pending)
      await expect(result).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
    expect(worker.terminate).toHaveBeenCalledOnce();

    const retry = request();
    expect(workers).toHaveLength(2);
    const [message] = workers[1].postMessage.mock.calls[0];
    workers[1].dispatchEvent(
      new MessageEvent('message', { data: { type: 'profile', id: message.id, profile } })
    );
    await expect(retry).resolves.toEqual(profile);
  });
});
