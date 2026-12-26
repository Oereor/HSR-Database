import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { createEnkaPlayerClient } from '../../api/_player/enka/client.js';
import type { EnkaRawAvatar } from '../../api/_player/enka/decode.js';
import { handlePlayerRequest } from '../../api/player.js';
import type { PlayerProfile } from '../../src/lib/player/contract.js';
import {
  completePlayerFixtures,
  createPlayerHarness,
  enkaRequestUid,
  fullyScoredCharacters,
  readEnkaFixture
} from './cloudflare-player-harness.js';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { baseline: { type: 'string' }, 'missing-benchmark': { type: 'string' } }
});
const candidate = positionals[0] ?? '.wrangler/player-upload/player.js';
const fixtures = new Map([
  ['100000001', completePlayerFixtures[0]],
  ['100000002', completePlayerFixtures[1]],
  ['100000003', completePlayerFixtures[2]],
  ['100000101', 'compatibility-missing-promotion.sanitized.json'],
  ['100000104', 'compatibility-missing-relic-level.sanitized.json']
]);
const bodies = new Map<string, string>();
for (const [uid, fixture] of fixtures) bodies.set(uid, await readEnkaFixture(fixture));

function variant(uid: string, change: (avatar: EnkaRawAvatar) => void) {
  const fixture: { detailInfo: { avatarDetailList: EnkaRawAvatar[] } } = JSON.parse(
    bodies.get('100000001')!
  );
  change(fixture.detailInfo.avatarDetailList[0]);
  bodies.set(uid, JSON.stringify(fixture));
}

variant('100000105', (avatar) => {
  avatar.relicList = [];
});
variant('100000106', (avatar) => {
  avatar.relicList![0].level = 99;
});
variant('100000107', (avatar) => {
  avatar.relicList![0].subAffixList![0].affixId = Number.MAX_SAFE_INTEGER;
});
variant('100000108', (avatar) => {
  avatar.relicList![0].subAffixList!.push({ ...avatar.relicList![0].subAffixList![0] });
});
variant('100000109', (avatar) => {
  avatar.relicList![0].subAffixList![0].step = 99;
});
variant('100000110', (avatar) => {
  avatar.rank = 6;
});
variant('100000111', (avatar) => {
  Reflect.set(avatar.relicList![0], 'level', null);
});
variant('100000112', (avatar) => {
  avatar.relicList![0].tid = Number.MAX_SAFE_INTEGER;
});
variant('100000113', (avatar) => {
  avatar.relicList!.push({ ...avatar.relicList![0] });
});
variant('100000114', (avatar) => {
  avatar.rank = 7;
});
variant('100000115', (avatar) => {
  const substats = avatar.relicList![0].subAffixList!;
  substats[0].cnt = 0;
});

function upstream(input: Request | string | URL, counted?: Map<string, number>) {
  const uid = enkaRequestUid(input);
  if (counted) counted.set(uid, (counted.get(uid) ?? 0) + 1);
  if (uid === '429') return new Response(null, { status: 429, headers: { 'Retry-After': '17' } });
  if (uid === '503') return new Response(null, { status: 503 });
  if (uid === '502') return new Response('not JSON');
  const body = bodies.get(uid);
  return body === undefined
    ? new Response(null, { status: 404 })
    : new Response(body, { headers: { 'Content-Type': 'application/json' } });
}

const origin = 'http://localhost';
const endpoint = `${origin}/api/player/`;
const cases = [
  ...[...bodies.keys()].map((uid) => ({
    query: `uid=${uid}`,
    method: 'GET',
    status: uid === '100000111' ? 502 : 200
  })),
  { query: 'uid=429', method: 'GET', status: 429 },
  { query: 'uid=502', method: 'GET', status: 502 },
  { query: 'uid=503', method: 'GET', status: 503 },
  { query: 'uid=404', method: 'GET', status: 404 },
  { query: 'uid=7&uid=8', method: 'GET', status: 400 },
  { query: 'uid=100000001', method: 'POST', status: 405 }
];
variant('100000116', (avatar) => {
  avatar.rank = Number.MAX_SAFE_INTEGER;
});

async function capture(response: Response) {
  const type = response.headers.get('Content-Type');
  return {
    status: response.status,
    headers: Object.fromEntries(
      ['Cache-Control', 'Content-Type', 'Allow', 'Retry-After', 'Location'].map((name) => [
        name,
        response.headers.get(name)
      ])
    ),
    body: type?.startsWith('application/json') ? await response.json() : await response.text()
  };
}

async function runWorker(bundle: string, compareNode: boolean) {
  const counted = new Map<string, number>();
  const worker = await createPlayerHarness(bundle, (request) => upstream(request, counted));
  const results = new Map<string, Awaited<ReturnType<typeof capture>>>();
  try {
    await worker.ready;
    for (const { query, method, status } of cases) {
      const url = `${endpoint}?${query}`;
      const response = await worker.dispatchFetch(url, { method });
      assert.equal(response.headers.has('Vercel-CDN-Cache-Control'), false);
      const actual = await capture(response);
      const label = `${method} ${query}`;
      results.set(label, actual);
      assert.equal(actual.status, status, label);
      if (compareNode) {
        const expected = await handlePlayerRequest(new Request(url, { method }), {
          client: createEnkaPlayerClient({ fetchImpl: async (input) => upstream(input) }),
          log: () => {}
        });
        assert.deepEqual(actual, await capture(expected), label);
      }
      if (status === 200) {
        const profile: PlayerProfile = actual.body;
        const scored = fullyScoredCharacters(profile);
        assert.ok(scored > 0, 'expected numerical whole-build and piece scores');
        if (['uid=100000001', 'uid=100000002', 'uid=100000003'].includes(query))
          assert.equal(scored, query === 'uid=100000003' ? 8 : 6);
        if (query === 'uid=100000105') assert.equal(scored, profile.characters.length - 1);
      }
    }

    assert.equal(counted.get('503'), 2);
    assert.equal(counted.get('429'), 1);
    const hit = await capture(
      await worker.dispatchFetch(`${endpoint}?uid=%20100000001%20&other=1`)
    );
    assert.deepEqual(hit, results.get('GET uid=100000001'));
    assert.equal(counted.get('100000001'), 1, 'a normalized cache hit should bypass Enka');
    results.set('cache hit', hit);

    const again = await capture(await worker.dispatchFetch(`${endpoint}?uid=429`));
    assert.deepEqual(again, results.get('GET uid=429'));
    assert.equal(counted.get('429'), 2, 'upstream errors are not cached');
    results.set('repeated upstream error', again);

    const redirect = await capture(
      await worker.dispatchFetch(`${origin}/api/player?uid=100000001`, {
        redirect: 'manual'
      })
    );
    assert.equal(redirect.status, 308);
    assert.equal(redirect.headers.Location, `${endpoint}?uid=100000001`);
    results.set('redirect', redirect);
    const unrelated = await capture(await worker.dispatchFetch(`${origin}/api/unused/`));
    assert.equal(unrelated.status, 404);
    results.set('unrelated route', unrelated);
    return results;
  } finally {
    await worker.dispose();
  }
}

const actual = await runWorker(candidate, !values.baseline);
if (values.baseline) {
  const before = await runWorker(values.baseline, false);
  for (const [label, expected] of before) assert.deepEqual(actual.get(label), expected, label);
  console.log(`[cloudflare:player-smoke] ${actual.size} full responses match the baseline bundle`);
}
const rankWorker = await createPlayerHarness(candidate, upstream);
try {
  const response = await rankWorker.dispatchFetch(`${endpoint}?uid=100000116`);
  assert.equal(response.status, 200);
  const extreme: PlayerProfile = await response.json();
  const aboveMax: PlayerProfile = structuredClone(actual.get('GET uid=100000114')!.body);
  aboveMax.characters[0].progression.rank = Number.MAX_SAFE_INTEGER;
  assert.deepEqual(extreme, aboveMax, 'ranks above configured upgrades preserve skill levels');
} finally {
  await rankWorker.dispose();
}
if (values['missing-benchmark']) {
  const counted = new Map<string, number>();
  const worker = await createPlayerHarness(values['missing-benchmark'], (request) =>
    upstream(request, counted)
  );
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const response = await worker.dispatchFetch(`${endpoint}?uid=100000001`);
      assert.equal(response.status, 200);
      const profile: PlayerProfile = await response.json();
      assert.ok(
        profile.characters.some(
          ({ relicScore }) =>
            relicScore?.build.status === 'unavailable' &&
            relicScore.build.reason === 'benchmark-unavailable'
        )
      );
      assert.equal(counted.get('100000001'), attempt, 'scoring failures are not cached');
      if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 25));
    }
  } finally {
    await worker.dispose();
  }
}
console.log('[cloudflare:player-smoke] contract, scores and cache checks passed');
