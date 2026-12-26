export const PLAYER_RESPONSE_FORMAT = 'enka-v1';
export const PLAYER_FORMAT_HEADER = 'X-HSR-Player-Format';
export const PLAYER_BODY_LIMIT = 2 * 1024 * 1024;
export const PLAYER_PROXY_TIMEOUT_MS = 10_000;

export function normalizePlayerUid(value: string): string | null {
  const uid = value.trim();
  return /^\d{1,20}$/.test(uid) ? uid : null;
}

export function readPlayerUid(url: URL): string | null {
  const values = url.searchParams.getAll('uid');
  return values.length === 1 ? normalizePlayerUid(values[0]) : null;
}
