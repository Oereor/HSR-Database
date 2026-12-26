export const VISUAL_ASSET_SCHEMA_VERSION = 20 as const;
export const GENERATED_ASSET_PREFIX = '/generated-assets/';

export const MISSING_IMAGE_UTILITY_KEY = 'missing-image';
export const UTILITY_ICON_KEYS = ['changelog', 'settings', MISSING_IMAGE_UTILITY_KEY] as const;
export type UtilityIconKey = (typeof UTILITY_ICON_KEYS)[number];

export const BRAND_ICON_KEYS = ['train-party'] as const;
export type BrandIconKey = (typeof BRAND_ICON_KEYS)[number];

export type VisualAssetUse =
  | 'character-icon'
  | 'character-preview'
  | 'character-portrait'
  | 'character-detail'
  | 'material-icon'
  | 'player-avatar'
  | 'light-cone-preview'
  | 'light-cone-portrait'
  | 'relic-set'
  | 'relic-piece'
  | 'relic-property'
  | 'element'
  | 'path'
  | 'path-large'
  | 'navigation'
  | 'branding'
  | 'utility'
  | 'endgame-mode'
  | 'enemy-icon'
  | 'enemy-figure';

export interface VisualAssetManifest {
  schemaVersion: typeof VISUAL_ASSET_SCHEMA_VERSION;
  urls: Partial<Record<VisualAssetUse, Record<string, string>>>;
}

export function isGeneratedAssetUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\/generated-assets\/(?:[A-Za-z0-9_-]+\/)+[A-Za-z0-9_-]+\.(?:png|webp|jpg)$/.test(value)
  );
}

export function resolveVisualAsset(
  source: VisualAssetManifest,
  use: VisualAssetUse,
  id: string | undefined
): string | undefined {
  if (source.schemaVersion !== VISUAL_ASSET_SCHEMA_VERSION || !id || !/^[A-Za-z0-9_-]+$/.test(id))
    return undefined;
  const url = source.urls[use]?.[id];
  return isGeneratedAssetUrl(url) ? url : undefined;
}
