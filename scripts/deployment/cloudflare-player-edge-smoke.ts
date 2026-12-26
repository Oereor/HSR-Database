import assert from 'node:assert/strict';
import { decodeEnkaResponse } from '../../src/lib/player/enka/decode.js';

const origin = new URL(process.argv[2]);
const endpoint = new URL('/api/player/', origin);
const fetchPlayer = (target: URL, init?: RequestInit) =>
  fetch(target, { signal: AbortSignal.timeout(25_000), ...init });

const invalid = await fetchPlayer(endpoint);
assert.equal(invalid.status, 400);
assert.deepEqual(await invalid.json(), { error: { code: 'INVALID_UID', retryable: false } });
const method = await fetchPlayer(endpoint, { method: 'POST' });
assert.equal(method.status, 405);
assert.equal(method.headers.get('allow'), 'GET');

if (!process.argv.includes('--routing-only')) {
  const uid = process.env.HSR_PLAYER_ACCEPTANCE_UID;
  assert.ok(
    uid && /^\d{1,20}$/.test(uid),
    'Set HSR_PLAYER_ACCEPTANCE_UID to an approved public Enka UID'
  );
  endpoint.searchParams.set('uid', uid);
  for (let sample = 1; sample <= 2; sample++) {
    const start = performance.now();
    const response = await fetchPlayer(endpoint).catch(() => {
      throw new Error('Player API request failed');
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-hsr-player-format'), 'enka-v1');
    const cache = response.headers.get('x-hsr-player-cache');
    assert.ok(cache === 'MISS' || cache === 'HIT', 'Expected versioned edge cache');
    const body = await response.text();
    const enka = decodeEnkaResponse(JSON.parse(body));
    assert.equal(enka.uid === uid, true, 'Unexpected Enka UID');
    console.log(
      JSON.stringify({
        sample,
        characters: enka.detailInfo.avatarDetailList?.length ?? 0,
        bytes: Buffer.byteLength(body),
        cache,
        wallMs: Math.round(performance.now() - start),
        cfRay: response.headers.get('cf-ray')
      })
    );
    if (sample === 1) await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
console.log(`[cloudflare:player-edge] passed ${origin.origin}`);
