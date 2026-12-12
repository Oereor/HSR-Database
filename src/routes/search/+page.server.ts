import { getOccurrenceMetadata } from '$lib/server/endgame';
import { getEnemyCardImageMap } from '$lib/server/enemy-assets';
import {
  getCatalog,
  getEnemyCatalog,
  getRelicCatalog,
  getSearchIndex
} from '$lib/server/generated';

export const prerender = true;

export async function load({ locals }) {
  const locale = locals.locale;
  const [searchIndex, characters, lightCones, relics, enemies, portraitMap, encounterMetadata] =
    await Promise.all([
      getSearchIndex(locale),
      getCatalog(locale, 'characters'),
      getCatalog(locale, 'light-cones'),
      getRelicCatalog(locale),
      getEnemyCatalog(locale),
      getEnemyCardImageMap(),
      getOccurrenceMetadata(locale)
    ]);
  const enemyIds = new Set(enemies.map((entry) => entry.id));
  const enemyPortraits = Object.fromEntries(
    [...portraitMap.entries()]
      .map(([id, url]) => [String(id), url] as const)
      .filter(([id]) => enemyIds.has(id))
  );

  return {
    searchIndex,
    characters,
    lightCones,
    relics,
    enemies,
    enemyPortraits,
    encounterMetadata
  };
}
