import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import {
  createPlayerHarness,
  enkaRequestUid,
  readEnkaFixture
} from './cloudflare-player-harness.js';

const candidate = process.argv[2] ?? '.wrangler/player-upload/player.js';
const body = await readEnkaFixture('compatibility-control-b.sanitized.json');
const calls = new Map<string, number>();
const worker = await createPlayerHarness(candidate, (request) => {
  const uid = enkaRequestUid(request);
  calls.set(uid, (calls.get(uid) ?? 0) + 1);
  if (uid === '429') return new Response(null, { status: 429, headers: { 'Retry-After': '17' } });
  if (uid === '503') return new Response(null, { status: 503 });
  if (uid === '100000002')
    return new Response(gzipSync(body), {
      headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' }
    });
  if (uid !== '100000001') return new Response(null, { status: 404 });
  return new Response(body, { headers: { 'Content-Type': 'application/json' } });
});

const origin = 'http://localhost';
const endpoint = origin + '/api/player/';
try {
  const alias = await worker.dispatchFetch(origin + '/api/player?uid=1', { redirect: 'manual' });
  assert.equal(alias.status, 308);
  assert.equal(alias.headers.get('location'), endpoint + '?uid=1');
  for (const [query, status] of [
    ['?uid=1&uid=2', 400],
    ['?uid=429', 429],
    ['?uid=503', 503],
    ['?uid=404', 404]
  ] as const) {
    const response = await worker.dispatchFetch(endpoint + query);
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    if (status === 429)
      assert.equal(
        ((await response.json()) as { error: { retryAfterSeconds: number } }).error
          .retryAfterSeconds,
        17
      );
  }
  assert.equal(calls.get('429'), 1);
  assert.equal(calls.get('503'), 2);
  assert.equal((await worker.dispatchFetch(endpoint, { method: 'POST' })).status, 405);

  const loopback = await worker.ready;
  for (const uid of ['100000001', '100000002']) {
    const url = new URL('/api/player/?uid=' + uid, loopback);
    const headers = { 'Accept-Encoding': 'gzip' };
    const miss = await fetch(url, { headers });
    assert.equal(miss.headers.get('x-hsr-player-cache'), 'MISS');
    assert.equal(miss.headers.get('x-hsr-player-format'), 'enka-v1');
    if (uid === '100000002') assert.equal(miss.headers.get('content-encoding'), 'gzip');
    assert.ok((await miss.text()) === body, 'Cache miss must decode to the original Enka body');
    let hit = false;
    for (let i = 0; i < 20; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const response = await fetch(url, { headers });
      assert.ok(
        (await response.text()) === body,
        'Cached response must decode to the original Enka body'
      );
      if (response.headers.get('x-hsr-player-cache') === 'HIT') {
        assert.equal(response.headers.has('x-hsr-cached-content-encoding'), false);
        hit = true;
        break;
      }
    }
    assert.ok(hit, 'Expected a cached Enka stream');
    console.log(
      JSON.stringify({
        rawBytes: Buffer.byteLength(body),
        encoding: miss.headers.get('content-encoding'),
        hit,
        cacheMissUpstreamCalls: calls.get(uid)
      })
    );
  }
} finally {
  await worker.dispose();
}
