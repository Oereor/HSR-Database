import {
  jsonResponse,
  parseRetryAfter,
  PlayerApiError,
  playerErrorResponse
} from '../src/lib/player/enka/errors.js';
import {
  PLAYER_BODY_LIMIT,
  PLAYER_FORMAT_HEADER,
  PLAYER_PROXY_TIMEOUT_MS,
  PLAYER_RESPONSE_FORMAT,
  readPlayerUid
} from '../src/lib/player/transport.js';

const endpoint = '/api/player/';
const upstream = 'https://enka.network/api/hsr/uid/';
const browserCache = 'public, max-age=0, must-revalidate';
const edgeCache = 'public, max-age=300';
const transientStatuses = new Set([500, 502, 503, 504]);

interface ProxyOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  cache?: Cache;
  version?: string;
  waitUntil?: (task: Promise<unknown>) => void;
}

async function requestEnka(uid: string, options: ProxyOptions): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  let failure: 'UPSTREAM_TIMEOUT' | 'UPSTREAM_UNAVAILABLE' = 'UPSTREAM_UNAVAILABLE';
  for (let attempt = 0; attempt < 2; attempt++) {
    const signal = AbortSignal.timeout(options.timeoutMs ?? PLAYER_PROXY_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetchImpl(upstream + uid + '/', {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'HSR-Database-PlayerInfo (+https://hsrarchive.cc)'
        },
        signal
      });
    } catch {
      failure = signal.aborted ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNAVAILABLE';
      continue;
    }
    if (response.status !== 200) {
      void response.body?.cancel().catch(() => undefined);
      if (response.status === 400) throw new PlayerApiError('INVALID_UID');
      if (response.status === 404) throw new PlayerApiError('PLAYER_NOT_FOUND');
      if (response.status === 429)
        throw new PlayerApiError(
          'RATE_LIMITED',
          parseRetryAfter(response.headers.get('Retry-After'))
        );
      failure = 'UPSTREAM_UNAVAILABLE';
      if (transientStatuses.has(response.status)) continue;
      break;
    }
    const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    const size = Number(response.headers.get('Content-Length') ?? 0);
    if (type !== 'application/json' || !response.body || size > PLAYER_BODY_LIMIT) {
      void response.body?.cancel().catch(() => undefined);
      throw new PlayerApiError('UPSTREAM_INVALID_RESPONSE');
    }
    return new Response(response.body, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        [PLAYER_FORMAT_HEADER]: PLAYER_RESPONSE_FORMAT,
        'Cache-Control': browserCache
      }
    });
  }
  throw new PlayerApiError(failure);
}

export async function proxyPlayer(request: Request, options: ProxyOptions = {}): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === '/api/player') {
    url.pathname = endpoint;
    return Response.redirect(url, 308);
  }
  if (url.pathname !== endpoint) return new Response('Not Found', { status: 404 });
  if (request.method !== 'GET')
    return jsonResponse({ error: { code: 'METHOD_NOT_ALLOWED', retryable: false } }, 405, {
      Allow: 'GET',
      'Cache-Control': 'no-store'
    });
  const uid = readPlayerUid(url);
  if (uid === null) return playerErrorResponse(new PlayerApiError('INVALID_UID'));
  const { cache, version, waitUntil } = options;
  let cacheKey: Request | undefined;
  if (cache && version && waitUntil) {
    const key = new URL(endpoint, url.origin);
    key.search = new URLSearchParams({ uid, version, format: PLAYER_RESPONSE_FORMAT }).toString();
    cacheKey = new Request(key);
    const hit = await cache.match(cacheKey).catch(() => undefined);
    if (hit) {
      const response = new Response(hit.body, hit);
      response.headers.set('Cache-Control', browserCache);
      response.headers.set('X-HSR-Player-Cache', 'HIT');
      return response;
    }
  }
  try {
    const response = await requestEnka(uid, options);
    if (cache && cacheKey && waitUntil) {
      const copy = response.clone();
      copy.headers.set('Cache-Control', edgeCache);
      waitUntil(cache.put(cacheKey, copy).catch(() => console.warn('Player cache write failed')));
    }
    response.headers.set('X-HSR-Player-Cache', cacheKey ? 'MISS' : 'BYPASS');
    return response;
  } catch (error) {
    return playerErrorResponse(
      error instanceof PlayerApiError ? error : new PlayerApiError('UPSTREAM_UNAVAILABLE')
    );
  }
}
