import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  CatalogEntry,
  Character,
  RelicCatalogEntry,
  RelicProperty,
  RelicSet
} from '../../src/lib/domain/types.js';
import { parseCharacterDetailIconKey } from '../../src/lib/domain/character-detail-icons.js';
import {
  BRAND_ICON_KEYS,
  UTILITY_ICON_KEYS,
  type VisualAssetUse
} from '../../src/lib/domain/visual-assets.js';
import { ENDGAME_MODES, ENDGAME_MODE_META } from '../../src/lib/domain/endgame-view.js';
import { NAVIGATION_ICON_KEYS } from '../../src/lib/domain/navigation-icons.js';
import {
  assertTrainingSharedData,
  assertCharacterTrainingData
} from '../../src/lib/domain/training/validation.js';
import { trainingId } from '../../src/lib/domain/training/index.js';
import { assertDataRoot, generatedRoot, staticGeneratedRoot } from '../data/paths.js';
import { readTable } from '../data/raw.js';
import { digest, type AssetCategory } from './source.js';

export interface AssetDemand {
  use: VisualAssetUse;
  key: string;
  type: AssetCategory;
  id: string;
  owners: string[];
  gamePath?: string;
}

const detailCategories = {
  property: 'character-property',
  skill: 'skill-icon',
  'skill-tree': 'trace-icon',
  rank: 'eidolon-icon',
  'ex-rank': 'ex-eidolon-icon'
} as const;

export const demandKey = ({ use, key }: AssetDemand) => `${use}:${key}`;
export const demandFingerprint = (demands: readonly AssetDemand[]) =>
  digest(JSON.stringify(demands));
const readJson = async <T>(file: string): Promise<T> =>
  JSON.parse(await readFile(file, 'utf8')) as T;
export async function readAssetRequirements(
  dataRoot = assertDataRoot(),
  views = generatedRoot,
  staticData = staticGeneratedRoot
): Promise<AssetDemand[]> {
  const localizedRoot = (locale: string) => path.join(views, 'views', locale);
  const catalog = <T>(locale: string, name: string) =>
    readJson<T[]>(path.join(localizedRoot(locale), 'catalogs', `${name}.json`));
  const details = <T>(locale: string, name: string, rows: { id: string }[]) =>
    Promise.all(
      rows.map(({ id }) =>
        readJson<T>(path.join(localizedRoot(locale), 'details', name, `${id}.json`))
      )
    );
  const demands = new Map<string, AssetDemand>();
  function add(
    use: VisualAssetUse,
    key: string,
    owner: string,
    type: AssetCategory = use as AssetCategory,
    id = key,
    gamePath?: string
  ) {
    if (!/^[A-Za-z0-9_-]+$/.test(key) || !/^[A-Za-z0-9_-]+$/.test(id))
      throw new Error(`Invalid asset demand: ${use}:${key} (${owner})`);
    const demand: AssetDemand = { use, key, type, id, owners: [owner], gamePath };
    const existing = demands.get(demandKey(demand));
    if (!existing) {
      demands.set(demandKey(demand), demand);
      return;
    }
    if (existing.type !== type || existing.id !== id || existing.gamePath !== gamePath)
      throw new Error(`Conflicting asset demands: ${demandKey(demand)}`);
    if (!existing.owners.includes(owner)) existing.owners.push(owner);
  }

  function addDetail(key: string | undefined, owner: string) {
    if (!key) return;
    const identity = parseCharacterDetailIconKey(key);
    if (!identity) throw new Error(`Invalid character detail asset key: ${key}`);
    add('character-detail', key, owner, detailCategories[identity.kind], identity.identity);
  }

  const [regular, extra, playerAvatars, training] = await Promise.all([
    readTable<{ AvatarID: number; AvatarSideIconPath?: string }>(dataRoot, 'AvatarConfig'),
    readTable<{ AvatarID: number; AvatarSideIconPath?: string }>(dataRoot, 'AvatarConfigLD'),
    readTable<{ ID: number }>(dataRoot, 'AvatarPlayerIcon'),
    readJson<unknown>(path.join(staticData, 'training', 'shared.json'))
  ]);
  const sideIcons = new Map(
    [...regular, ...extra].map((row) => [String(row.AvatarID), row.AvatarSideIconPath])
  );
  assertTrainingSharedData(training);
  for (const { id } of training.materials) add('material-icon', id, `ItemConfig:${id}`);
  for (const { ID } of playerAvatars) add('player-avatar', String(ID), `AvatarPlayerIcon:${ID}`);
  for (const id of NAVIGATION_ICON_KEYS) add('navigation', id, `navigation:${id}`);
  for (const id of BRAND_ICON_KEYS) add('branding', id, `branding:${id}`);
  for (const id of UTILITY_ICON_KEYS) add('utility', id, `utility:${id}`);
  for (const mode of ENDGAME_MODES)
    add('endgame-mode', ENDGAME_MODE_META[mode].iconKey, `endgame:${mode}`);
  add('relic-property', 'IconJoy', 'player-stat:ElationDamageAddedRatioBase');

  const trained = new Set<string>();
  for (const locale of ['zh-CN', 'en']) {
    const [characters, cones, relics, properties, enemies] = await Promise.all([
      catalog<CatalogEntry>(locale, 'characters'),
      catalog<CatalogEntry>(locale, 'light-cones'),
      catalog<RelicCatalogEntry>(locale, 'relics'),
      catalog<RelicProperty>(locale, 'relic-properties'),
      catalog<{ id: string; representative: { weaknesses: { element: string }[] } }>(
        locale,
        'enemies'
      )
    ]);
    const [characterViews, relicViews] = await Promise.all([
      details<Character>(locale, 'characters', characters),
      details<RelicSet>(locale, 'relics', relics)
    ]);
    for (const entry of characters) {
      const owner = `AvatarID:${entry.id}`;
      const gamePath = sideIcons.get(entry.id);
      if (!gamePath) throw new Error(`Missing AvatarSideIconPath for ${owner}`);
      add('character-icon', entry.id, owner, 'character-icon', entry.id, gamePath);
      add('character-preview', entry.id, owner);
      add('character-portrait', entry.id, owner);
      if (entry.element) add('element', entry.element, owner);
      if (trained.has(entry.id)) continue;
      const shard = await readJson<unknown>(
        path.join(staticData, 'training', 'characters', `${trainingId(entry.id)}.json`)
      );
      assertCharacterTrainingData(shard);
      for (const profile of shard.profiles)
        for (const node of profile.nodes) addDetail(node.iconKey, owner);
      trained.add(entry.id);
    }
    for (const character of characterViews) {
      const owner = `AvatarID:${character.id}`;
      for (const key of Object.values(character.baseStats.iconKeys ?? {})) addDetail(key, owner);
      for (const profile of Object.values(character.profiles)) {
        if (!profile) continue;
        addDetail(profile.energy.iconKey, owner);
        for (const card of profile.skillCards) {
          addDetail(card.iconKey, owner);
          for (const variant of card.variants) addDetail(variant.iconKey, owner);
        }
        for (const effect of profile.specialEffects) addDetail(effect.skill.iconKey, owner);
        for (const entry of [...profile.traces, ...profile.eidolons, ...profile.exEidolons])
          addDetail(entry.iconKey, owner);
      }
    }
    for (const entry of cones) {
      const owner = `EquipmentID:${entry.id}`;
      add('light-cone-preview', entry.id, owner);
      add('light-cone-portrait', entry.id, owner);
    }
    for (const entry of [...characters, ...cones]) {
      if (!entry.path) continue;
      add('path', entry.path, `catalog:${entry.id}`);
      add('path-large', entry.path, `catalog:${entry.id}`, 'path');
    }
    for (const set of relicViews) {
      const owner = `SetID:${set.id}`;
      const planar = set.category === 'planar';
      add('relic-set', set.id, owner, planar ? 'planar-set' : 'relic-set');
      for (const piece of set.pieces)
        add(
          'relic-piece',
          piece.id,
          `${owner}:${piece.slot}`,
          planar ? 'planar-piece' : 'relic-piece'
        );
    }
    for (const property of properties)
      if (property.iconKey)
        add('relic-property', property.iconKey, `property:${property.propertyType}`);
    for (const entry of enemies) {
      const owner = `MonsterTemplateID:${entry.id}`;
      add('enemy-icon', entry.id, owner);
      add('enemy-figure', entry.id, owner);
      for (const { element } of entry.representative.weaknesses) add('element', element, owner);
    }
  }
  return [...demands.values()]
    .map((demand) => ({ ...demand, owners: demand.owners.sort() }))
    .sort((left, right) => demandKey(left).localeCompare(demandKey(right), 'en'));
}
