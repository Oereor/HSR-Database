import manifestJson from '$lib/generated-assets/manifest.json';
import {
  resolveVisualAsset,
  type BrandIconKey,
  type UtilityIconKey,
  type VisualAssetManifest,
  type VisualAssetUse
} from '$lib/domain/visual-assets';
import type { CharacterDetailIconKey } from '$lib/domain/character-detail-icons';
import type { EndgameModeIconKey } from '$lib/domain/endgame-view';
import type { NavigationIconKey } from '$lib/navigation';

const manifest = manifestJson as VisualAssetManifest;

function resolver<TKey extends string = string>(use: VisualAssetUse) {
  return (key: TKey | undefined, source: VisualAssetManifest = manifest) =>
    resolveVisualAsset(source, use, key);
}

const numericId = (id: string | undefined) => (id && /^[1-9]\d*$/.test(id) ? id : undefined);

export function resolveMaterialIconAsset(itemId: string | undefined, source = manifest) {
  return resolveVisualAsset(source, 'material-icon', numericId(itemId));
}

export function resolvePathIconAsset(
  id: string | undefined,
  size: 'standard' | 'large' = 'standard',
  source = manifest
) {
  return resolveVisualAsset(source, size === 'large' ? 'path-large' : 'path', id);
}
export const resolveCharacterIconAsset = resolver('character-icon');
export const resolveCharacterPreviewAsset = resolver('character-preview');
export const resolveCharacterPortraitAsset = resolver('character-portrait');
export const resolvePlayerAvatarAsset = resolver('player-avatar');
export const resolveCharacterDetailIconAsset = resolver<CharacterDetailIconKey>('character-detail');
export const resolveLightConePreviewAsset = resolver('light-cone-preview');
export const resolveLightConePortraitAsset = resolver('light-cone-portrait');
export const resolveRelicSetIconAsset = resolver('relic-set');
export const resolveRelicPieceIconAsset = resolver('relic-piece');
export const resolveRelicPropertyIconAsset = resolver('relic-property');
export const resolveElementIconAsset = resolver('element');
export const resolveNavigationIconAsset = resolver<NavigationIconKey>('navigation');
export const resolveBrandIconAsset = resolver<BrandIconKey>('branding');
export const resolveUtilityIconAsset = resolver<UtilityIconKey>('utility');
export const resolveEndgameModeIconAsset = resolver<EndgameModeIconKey>('endgame-mode');

export const getCharacterIconUrl = resolveCharacterIconAsset;
export const getCharacterPreviewUrl = resolveCharacterPreviewAsset;
export const getCharacterPortraitUrl = resolveCharacterPortraitAsset;
export const getPlayerAvatarUrl = resolvePlayerAvatarAsset;
export const getCharacterDetailIconUrl = resolveCharacterDetailIconAsset;
export const getLightConePreviewUrl = resolveLightConePreviewAsset;
export const getLightConePortraitUrl = resolveLightConePortraitAsset;
export const getRelicSetIconUrl = resolveRelicSetIconAsset;
export const getRelicPieceIconUrl = resolveRelicPieceIconAsset;
export const getRelicPropertyIconUrl = resolveRelicPropertyIconAsset;
export const getElementIconUrl = resolveElementIconAsset;
export const getNavigationIconUrl = resolveNavigationIconAsset;
export const getBrandIconUrl = resolveBrandIconAsset;
export const getUtilityIconUrl = resolveUtilityIconAsset;
export const getEndgameModeIconUrl = resolveEndgameModeIconAsset;
export const getPathIconUrl = resolvePathIconAsset;
