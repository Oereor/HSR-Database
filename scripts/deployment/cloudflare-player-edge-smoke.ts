import assert from 'node:assert/strict';
import type { PlayerRelicScorePresentationV2 } from '../../src/lib/player/relic-rating-v2-contract.js';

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
    uid && /^\d+$/.test(uid),
    'Set HSR_PLAYER_ACCEPTANCE_UID to an approved public Enka UID'
  );
  endpoint.searchParams.set('uid', uid);
  for (let sample = 1; sample <= 2; sample++) {
    const start = performance.now();
    const response = await fetchPlayer(endpoint).catch(() => {
      throw new Error('Player API request failed');
    });
    assert.equal(response.status, 200);
    const profile = (await response.json()) as {
      characters: { relicScore: PlayerRelicScorePresentationV2 }[];
    };
    const scores = profile.characters.map((character) => character.relicScore);
    const complete = scores.filter(
      ({ build, pieces }) =>
        build.status === 'available' &&
        Number.isFinite(build.score) &&
        Object.values(pieces).length === 6 &&
        Object.values(pieces).every(
          (piece) => piece?.status === 'available' && Number.isFinite(piece.score)
        )
    );
    assert.ok(complete.length, 'Expected numerical scores for a complete build and its six relics');
    console.log(
      JSON.stringify({
        sample,
        characters: scores.length,
        fullyScored: complete.length,
        wallMs: Math.round(performance.now() - start),
        cfRay: response.headers.get('cf-ray')
      })
    );
  }
}
console.log(`[cloudflare:player-edge] passed ${origin.origin}`);
