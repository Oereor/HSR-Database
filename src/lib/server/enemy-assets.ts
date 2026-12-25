import json from '../generated-assets/manifest.json';
import { resolveVisualAsset, type VisualAssetManifest } from '../domain/visual-assets.js';

const manifest = json as VisualAssetManifest;

export function enemyImageMaps(source: VisualAssetManifest) {
  const maps = {
    cards: new Map<number, string>(),
    heroes: new Map<number, string>()
  };
  for (const [use, map] of [
    ['enemy-icon', maps.cards],
    ['enemy-figure', maps.heroes]
  ] as const)
    for (const id of Object.keys(source.urls[use] ?? {})) {
      if (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id))) continue;
      const url = resolveVisualAsset(source, use, id);
      if (url) map.set(Number(id), url);
    }
  return maps;
}

const maps = enemyImageMaps(manifest);

export function getEnemyCardImageMap(): Promise<ReadonlyMap<number, string>> {
  return Promise.resolve(maps.cards);
}

export function getEnemyCardImageUrl(templateId: number): Promise<string | undefined> {
  return Promise.resolve(maps.cards.get(templateId));
}

export function getEnemyHeroImageUrl(templateId: number): Promise<string | undefined> {
  return Promise.resolve(maps.heroes.get(templateId));
}
