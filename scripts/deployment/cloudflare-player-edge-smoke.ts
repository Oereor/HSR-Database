import assert from 'node:assert/strict';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { decodeEnkaResponse } from '../../src/lib/player/enka/decode.js';
import {
  expectResponse,
  expectStatus,
  smokeBody,
  smokeRequest,
  type SmokeBudget
} from './cloudflare-edge-smoke.js';

export async function playerRoutingSmoke(origin: URL, budget?: SmokeBudget) {
  const endpoint = new URL('/api/player/', origin);
  const request = smokeRequest(origin, 25_000, budget);
  const invalid = await request(endpoint, { redirect: 'manual' });
  expectStatus(invalid, endpoint, 400);
  expectResponse(
    isDeepStrictEqual(await smokeBody(invalid, endpoint, 'json'), {
      error: { code: 'INVALID_UID', retryable: false }
    }),
    'Expected the INVALID_UID response',
    endpoint,
    invalid
  );
  const method = await request(endpoint, { method: 'POST', redirect: 'manual' });
  expectStatus(method, endpoint, 405);
  expectResponse(method.headers.get('allow') === 'GET', 'Expected Allow: GET', endpoint, method);
}

async function playerAcceptanceSmoke(origin: URL) {
  const uid = process.env.HSR_PLAYER_ACCEPTANCE_UID;
  assert.ok(
    uid && /^\d{1,20}$/.test(uid),
    'Set HSR_PLAYER_ACCEPTANCE_UID to an approved public Enka UID'
  );
  const endpoint = new URL('/api/player/', origin);
  const fetchPlayer = smokeRequest(origin, 25_000);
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

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const origin = new URL(process.argv[2]);
  await playerRoutingSmoke(origin);
  if (!process.argv.includes('--routing-only')) await playerAcceptanceSmoke(origin);
  console.log(`[cloudflare:player-edge] passed ${origin.origin}`);
}
