import { createPlayerProfileCache } from './cache.js';
import { createComputeClient, PlayerComputeError, type ComputePlayer } from './compute-client.js';
import type { PlayerErrorCode, PlayerErrorResponse, PlayerProfile } from './contract.js';
import { normalizePlayerUid, PLAYER_BODY_LIMIT, PLAYER_FORMAT_HEADER } from './transport.js';
export { normalizePlayerUid } from './transport.js';

const PLAYER_ERROR_CODES = new Set<PlayerErrorCode>([
  'INVALID_UID',
  'PLAYER_NOT_FOUND',
  'RATE_LIMITED',
  'UPSTREAM_TIMEOUT',
  'UPSTREAM_UNAVAILABLE',
  'UPSTREAM_INVALID_RESPONSE'
]);

export class PlayerApiError extends Error {
  readonly code: PlayerErrorCode;
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;

  constructor(code: PlayerErrorCode, retryable: boolean, retryAfterSeconds?: number) {
    super(code);
    this.name = 'PlayerApiError';
    this.code = code;
    this.retryable = retryable;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function parseErrorResponse(value: unknown): PlayerErrorResponse['error'] | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const error = (value as Record<string, unknown>).error;
  if (!error || typeof error !== 'object' || Array.isArray(error)) return null;
  const record = error as Record<string, unknown>;
  if (
    typeof record.code !== 'string' ||
    !PLAYER_ERROR_CODES.has(record.code as PlayerErrorCode) ||
    typeof record.retryable !== 'boolean'
  ) {
    return null;
  }
  if (
    record.retryAfterSeconds !== undefined &&
    (!Number.isSafeInteger(record.retryAfterSeconds) || Number(record.retryAfterSeconds) < 0)
  ) {
    return null;
  }
  return {
    code: record.code as PlayerErrorCode,
    retryable: record.retryable,
    ...(record.retryAfterSeconds === undefined
      ? {}
      : { retryAfterSeconds: Number(record.retryAfterSeconds) })
  };
}

export interface PlayerProfileClient {
  fetchPlayerProfile(uid: string, signal?: AbortSignal): Promise<PlayerProfile>;
  clear(): void;
}

async function readPlayerBytes(response: Response): Promise<ArrayBuffer> {
  if (!response.body || Number(response.headers.get('Content-Length')) > PLAYER_BODY_LIMIT)
    throw new PlayerApiError('UPSTREAM_INVALID_RESPONSE', true);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > PLAYER_BODY_LIMIT) {
        void reader.cancel().catch(() => undefined);
        throw new PlayerApiError('UPSTREAM_INVALID_RESPONSE', true);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

export function createPlayerProfileClient(
  options: {
    fetchImpl?: typeof fetch;
    compute?: ComputePlayer;
    now?: () => number;
    ttlMs?: number;
  } = {}
): PlayerProfileClient {
  const cache = createPlayerProfileCache({ now: options.now, ttlMs: options.ttlMs });
  const compute = options.compute ?? createComputeClient();

  async function request(uid: string, signal: AbortSignal): Promise<PlayerProfile> {
    const fetchImpl = options.fetchImpl ?? globalThis.fetch;
    let response: Response;
    try {
      response = await fetchImpl(`/api/player/?${new URLSearchParams({ uid })}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(24_000)])
      });
    } catch {
      signal.throwIfAborted();
      throw new PlayerApiError('UPSTREAM_UNAVAILABLE', true);
    }

    if (!response.ok) {
      const error = parseErrorResponse(await response.json().catch(() => undefined));
      if (!error) throw new PlayerApiError('UPSTREAM_INVALID_RESPONSE', true);
      throw new PlayerApiError(error.code, error.retryable, error.retryAfterSeconds);
    }

    try {
      const bytes = await readPlayerBytes(response);
      signal.throwIfAborted();
      return await compute(uid, response.headers.get(PLAYER_FORMAT_HEADER), bytes, signal);
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof PlayerApiError) throw error;
      if (error instanceof PlayerComputeError) throw new PlayerApiError(error.code, true);
      throw new PlayerApiError('UPSTREAM_UNAVAILABLE', true);
    }
  }

  return {
    fetchPlayerProfile(value, signal) {
      const uid = normalizePlayerUid(value);
      if (!uid) return Promise.reject(new PlayerApiError('INVALID_UID', false));
      return cache.getOrLoad(uid, (active) => request(uid, active), signal);
    },
    clear: () => cache.clear()
  };
}

const defaultClient = createPlayerProfileClient();

export const fetchPlayerProfile = (uid: string, signal?: AbortSignal): Promise<PlayerProfile> =>
  defaultClient.fetchPlayerProfile(uid, signal);
