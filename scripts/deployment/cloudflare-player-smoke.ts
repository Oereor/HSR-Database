import assert from 'node:assert/strict';
import { createEnkaPlayerClient } from '../../api/_player/enka/client.js';
import { handlePlayerRequest } from '../../api/player.js';
import {
  createPlayerHarness,
  enkaRequestUid,
  fullyScoredCharacters,
  readEnkaFixture
} from './cloudflare-player-harness.js';

const fixtures = new Map([
  ['100000001', 'phase1-player.sanitized.json'],
  ['100000101', 'compatibility-missing-promotion.sanitized.json'],
  ['100000104', 'compatibility-missing-relic-level.sanitized.json']
]);
const bodies = new Map<string, string>();
for (const [uid, fixture] of fixtures) bodies.set(uid, await readEnkaFixture(fixture));
const incomplete = JSON.parse(bodies.get('100000001')!);
incomplete.detailInfo.avatarDetailList[0].relicList = [];
bodies.set('100000105', JSON.stringify(incomplete));

const counted = new Map<string, number>();
function upstream(input: Request | string | URL, count = false) {
  const uid = enkaRequestUid(input);
  if (count) counted.set(uid, (counted.get(uid) ?? 0) + 1);
  if (uid === '429') return new Response(null, { status: 429, headers: { 'Retry-After': '17' } });
  if (uid === '503') return new Response(null, { status: 503 });
  if (uid === '502') return new Response('not JSON');
  const body = bodies.get(uid);
  return body === undefined
    ? new Response(null, { status: 404 })
    : new Response(body, { headers: { 'Content-Type': 'application/json' } });
}

const start = performance.now();
const mf = await createPlayerHarness(
  process.argv[2] ?? '.wrangler/player-upload/player.js',
  (request) => upstream(request, true)
);

try {
  await mf.ready;
  console.log(
    `[cloudflare:player-smoke] workerd_ready_ms=${Math.round(performance.now() - start)}`
  );
  const origin = 'http://localhost';
  const cases = [
    ...[...bodies.keys()].map((uid) => ({ query: `uid=${uid}`, method: 'GET', status: 200 })),
    { query: 'uid=429', method: 'GET', status: 429 },
    { query: 'uid=502', method: 'GET', status: 502 },
    { query: 'uid=503', method: 'GET', status: 503 },
    { query: 'uid=404', method: 'GET', status: 404 },
    { query: 'uid=7&uid=8', method: 'GET', status: 400 },
    { query: 'uid=100000001', method: 'POST', status: 405 }
  ];
  for (const { query, method, status } of cases) {
    const url = `${origin}/api/player/?${query}`;
    const started = performance.now();
    const response = await mf.dispatchFetch(url, { method });
    const actual = await response.json();
    const wallMs = performance.now() - started;
    const expected = await handlePlayerRequest(new Request(url, { method }), {
      client: createEnkaPlayerClient({ fetchImpl: async (input) => upstream(input) }),
      log: () => {}
    });
    assert.equal(response.status, status);
    assert.equal(response.status, expected.status);
    for (const header of ['Cache-Control', 'Content-Type', 'Allow'])
      assert.equal(response.headers.get(header), expected.headers.get(header));
    assert.equal(response.headers.has('Vercel-CDN-Cache-Control'), false);
    assert.deepEqual(actual, await expected.json());
    if (status === 200) {
      const available = fullyScoredCharacters(actual);
      assert.ok(available > 0, 'expected numerical whole-build and piece scores');
      if (query === 'uid=100000001') assert.equal(available, 6);
      if (query === 'uid=100000105') assert.ok(available < actual.characters.length);
      console.log(
        `[cloudflare:player-smoke] characters=${actual.characters.length} fully_scored=${available} wall_ms=${wallMs.toFixed(1)}`
      );
    }
  }

  assert.equal(counted.get('503'), 2);
  assert.equal(counted.get('429'), 1);
  const hitStart = performance.now();
  const hit = await mf.dispatchFetch(`${origin}/api/player/?uid=%20100000001%20&other=1`);
  assert.equal(hit.status, 200);
  await hit.arrayBuffer();
  assert.equal(counted.get('100000001'), 1, 'a normalized cache hit should bypass Enka');
  console.log(
    `[cloudflare:player-smoke] cache_hit_ms=${(performance.now() - hitStart).toFixed(1)}`
  );
  const again = await mf.dispatchFetch(`${origin}/api/player/?uid=429`);
  assert.equal(again.status, 429);
  assert.equal(counted.get('429'), 2, 'upstream errors are not cached');
  const redirect = await mf.dispatchFetch(`${origin}/api/player?uid=100000001`, {
    redirect: 'manual'
  });
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('Location'), `${origin}/api/player/?uid=100000001`);
  const unrelated = await mf.dispatchFetch(`${origin}/api/unused/`);
  assert.equal(unrelated.status, 404);
  console.log('[cloudflare:player-smoke] contract, scores and cache checks passed');
} finally {
  await mf.dispose();
}
