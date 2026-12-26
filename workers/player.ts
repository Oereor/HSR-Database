import packedJson from '../.wrangler/player-data/index.json' with { type: 'json' };
import quantileBytes from '../.wrangler/player-data/quantiles.bin';
import { createEnkaPlayerLoader } from '../api/_player/enka/client.js';
import {
  handlePlayerRequest,
  logPlayerEvent,
  playerBrowserCache,
  readPlayerUid
} from '../api/_player/handler.js';
import {
  scorePlayerRatingV2Build,
  type PlayerCharacterScorer
} from '../src/lib/server/relic-score/build-scorer.js';
import type { PackedPlayerData } from './player-data.js';

interface Environment {
  VERSION?: { id: string };
}

interface Context {
  waitUntil(promise: Promise<unknown>): void;
}

const playerPath = '/api/player/';
const cacheTtl = 'public, max-age=300';
const client = { fetchPlayerProfile: createEnkaPlayerLoader() };
const packed = packedJson as PackedPlayerData;
const bytesPerRow = packed.pointsPerRow * Float64Array.BYTES_PER_ELEMENT;
if (packed.pointsPerRow !== 257 || quantileBytes.byteLength !== packed.rowCount * bytesPerRow)
  throw new Error('Invalid Cloudflare Player quantile module');

const scoreCharacter: PlayerCharacterScorer = (build, runtime, relics) => {
  const id = build.avatarId;
  const result = scorePlayerRatingV2Build(
    build,
    runtime,
    {
      profile: packed.profileById[id],
      reference: packed.reference,
      validatedQuantiles(slot, main) {
        const row = packed.rowByDistribution[`${id}:${slot}:${main}`];
        if (row !== undefined)
          return new Float64Array(quantileBytes, row * bytesPerRow, packed.pointsPerRow);
      }
    },
    relics
  );
  const reasons = [result.score.build, ...Object.values(result.score.pieces)];
  if (
    reasons.some(
      (score) => score?.status === 'unavailable' && score.reason === 'benchmark-unavailable'
    )
  )
    return { ...result, diagnostic: 'BENCHMARK_MISSING_OR_STALE' };
  return result;
};

export default {
  async fetch(request: Request, env: Environment, context: Context): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/player') {
      url.pathname = playerPath;
      return Response.redirect(url, 308);
    }
    if (url.pathname !== playerPath) return new Response('Not Found', { status: 404 });

    const uid = request.method === 'GET' ? readPlayerUid(url) : null;
    const cache = (caches as CacheStorage & { default: Cache }).default;
    let cacheKey: Request | undefined;
    if (uid !== null && env.VERSION) {
      const key = new URL(playerPath, url.origin);
      key.searchParams.set('uid', uid);
      key.searchParams.set('version', env.VERSION.id);
      cacheKey = new Request(key);
      const hit = await cache.match(cacheKey).catch(() => undefined);
      if (hit) {
        const response = new Response(hit.body, hit);
        response.headers.set('Cache-Control', playerBrowserCache);
        return response;
      }
    }

    let scoringFailed = false;
    const response = await handlePlayerRequest(
      request,
      {
        client,
        scoreCharacter,
        traceBonuses: packed.traceBonuses,
        log(event) {
          if (event.event === 'scoring_failure') scoringFailed = true;
          logPlayerEvent(event);
        }
      },
      uid
    );
    if (response.ok && cacheKey && !scoringFailed) {
      const copy = response.clone();
      copy.headers.set('Cache-Control', cacheTtl);
      context.waitUntil(
        cache.put(cacheKey, copy).catch(() => console.warn('Player cache write failed'))
      );
    }
    return response;
  }
};
