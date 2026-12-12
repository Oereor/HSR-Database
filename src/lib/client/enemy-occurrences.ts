import {
  assertEnemyOccurrenceShard,
  ENEMY_OCCURRENCE_SCHEMA_VERSION,
  type EnemyOccurrenceShard
} from '../domain/enemy-occurrences.js';

interface Availability {
  locale: EnemyOccurrenceShard['locale'];
  templateId: string;
  revision: string;
  monsterIds: readonly string[];
}

async function requestShard({ locale, templateId, revision, monsterIds }: Availability) {
  // The static path is stable across releases. Revalidate the HTTP cache on a new revision.
  const response = await fetch(`/generated/${locale}/enemy-occurrences/${templateId}`, {
    cache: 'no-cache'
  });
  if (!response.ok) throw new Error(`Enemy occurrences: HTTP ${response.status}`);
  const value: unknown = await response.json();
  assertEnemyOccurrenceShard(value, locale, templateId, monsterIds);
  if (!('revision' in value) || value.revision !== revision)
    throw new Error(`Enemy occurrence revision mismatch: ${locale}:${templateId}`);
  return value;
}

const cache = new Map<string, Promise<EnemyOccurrenceShard>>();

export function loadEnemyOccurrences(input: Availability): Promise<EnemyOccurrenceShard> {
  const { locale, templateId, revision } = input;
  const key = `${ENEMY_OCCURRENCE_SCHEMA_VERSION}:${revision}:${locale}:${templateId}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const request = requestShard(input).catch((error: unknown) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, request);
  return request;
}
