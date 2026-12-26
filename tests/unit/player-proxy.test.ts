import { describe, expect, it, vi } from 'vitest';
import { proxyPlayer } from '../../workers/player-proxy.js';

const origin = 'https://example.test';
const request = (uid = '100000001', init?: RequestInit) =>
  new Request(`${origin}/api/player/?uid=${uid}`, init);

describe('Enka streaming proxy', () => {
  it('streams the original JSON bytes and strips upstream headers', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(' { "raw": 1 }\n', {
        headers: { 'Content-Type': 'application/json', 'Set-Cookie': 'private=1' }
      })
    );
    const response = await proxyPlayer(
      request('100000001', { headers: { Authorization: 'test' } }),
      { fetchImpl }
    );
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://enka.network/api/hsr/uid/100000001/',
      expect.objectContaining({
        redirect: 'manual',
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip',
          'User-Agent': expect.any(String)
        }
      })
    );
    expect(response.headers.get('X-HSR-Player-Format')).toBe('enka-v1');
    expect(response.headers.has('Set-Cookie')).toBe(false);
    expect(await response.text()).toBe(' { "raw": 1 }\n');
  });

  it('restricts the URL, UID, payload headers and HTTP method', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response('{', {
        headers: { 'Content-Type': 'application/json', 'Content-Length': '4000000' }
      })
    );
    expect((await proxyPlayer(request('1&uid=2'), { fetchImpl })).status).toBe(400);
    expect((await proxyPlayer(request('0'.repeat(21)), { fetchImpl })).status).toBe(400);
    expect((await proxyPlayer(request('1', { method: 'POST' }), { fetchImpl })).status).toBe(405);
    expect(
      (await proxyPlayer(new Request(origin + '/api/player/nested'), { fetchImpl })).status
    ).toBe(404);
    expect(fetchImpl).not.toHaveBeenCalled();
    const redirect = await proxyPlayer(new Request(origin + '/api/player?uid=1'), { fetchImpl });
    expect(redirect.status).toBe(308);
    expect(redirect.headers.get('Location')).toBe(origin + '/api/player/?uid=1');
    expect((await proxyPlayer(request(), { fetchImpl })).status).toBe(502);
  });

  it('maps upstream errors and retries only transport or transient status failures', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': '12' } }))
      .mockResolvedValueOnce(Response.redirect('https://example.net/', 302));
    const limited = await proxyPlayer(request(), { fetchImpl });
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({
      error: { code: 'RATE_LIMITED', retryable: true, retryAfterSeconds: 12 }
    });
    expect((await proxyPlayer(request(), { fetchImpl })).status).toBe(503);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const timeout = vi.fn<typeof fetch>().mockImplementation(async (_, options) => {
      await new Promise<void>((resolve) => setTimeout(resolve, 10));
      options!.signal!.throwIfAborted();
      return Response.json({});
    });
    expect((await proxyPlayer(request(), { fetchImpl: timeout, timeoutMs: 1 })).status).toBe(504);
    expect(timeout).toHaveBeenCalledTimes(2);
  });

  it('isolates cached raw streams by deployment and normalized UID', async () => {
    const storage = new Map<string, Response>();
    const cache = {
      match: async (key: Request) => storage.get(key.url)?.clone(),
      put: async (key: Request, value: Response) => {
        storage.set(key.url, new Response(await value.text(), value));
      }
    } as unknown as Cache;
    const tasks: Promise<unknown>[] = [];
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response('malformed', {
          headers: { 'Content-Type': 'application/json' }
        })
    );
    const options = {
      cache,
      version: 'first',
      waitUntil: (task: Promise<unknown>) => tasks.push(task),
      fetchImpl
    };
    const miss = await proxyPlayer(request(), options);
    expect(miss.headers.get('X-HSR-Player-Cache')).toBe('MISS');
    expect(await miss.text()).toBe('malformed');
    await Promise.all(tasks);
    const hit = await proxyPlayer(request(' 100000001 '), options);
    expect(hit.headers.get('X-HSR-Player-Cache')).toBe('HIT');
    expect(await hit.text()).toBe('malformed');
    expect(fetchImpl).toHaveBeenCalledOnce();
    const next = await proxyPlayer(request(), { ...options, version: 'next' });
    expect(next.headers.get('X-HSR-Player-Cache')).toBe('MISS');
    expect(await next.text()).toBe('malformed');
    await Promise.all(tasks);
  });
});
