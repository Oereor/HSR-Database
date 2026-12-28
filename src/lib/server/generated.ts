import type { GameLabels } from '$lib/domain/game-labels';
import type { EnhancementComparison } from '$lib/domain/enhancement-comparison';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  CatalogEntry,
  DataManifest,
  Enemy,
  EnemyCatalogEntry,
  HomepageVersionData,
  PublicSiteVersion,
  RelicCatalogEntry,
  RelicProperty
} from '$lib/domain/types';
import type { GlobalSearchIndex, SearchLocale } from '$lib/domain/search-index';
import type { CategorySlug } from '$lib/domain/constants';
import {
  TEAM_RECOMMENDATIONS_ARTIFACT,
  type CharacterTeamRecommendations
} from '$lib/domain/team-recommendation';

const root = path.resolve('src', 'lib', 'generated');
const staticGeneratedRoot = path.resolve('static', 'generated');
const gameLabelsCache = new Map<SearchLocale, Promise<GameLabels>>();
const searchIndexCache = new Map<string, Promise<GlobalSearchIndex>>();

async function readJson<T>(locale: SearchLocale, ...segments: string[]): Promise<T> {
  return JSON.parse(await readFile(path.join(root, 'views', locale, ...segments), 'utf8')) as T;
}

async function readRootJson<T>(...segments: string[]): Promise<T> {
  return JSON.parse(await readFile(path.join(root, ...segments), 'utf8')) as T;
}

export const getManifest = () => readRootJson<DataManifest>('manifest.json');
// Share only the compact availability map across prerendered pages. Dev reads live files.
async function readOccurrenceIndex() {
  const { locales, dataRevision } = await getManifest();
  return {
    revision: dataRevision,
    'zh-CN': locales['zh-CN'].enemyOccurrences,
    en: locales.en.enemyOccurrences
  };
}
let occurrenceIndex: ReturnType<typeof readOccurrenceIndex> | undefined;
export const getEnemyOccurrenceIndex = () =>
  import.meta.env.PROD ? (occurrenceIndex ??= readOccurrenceIndex()) : readOccurrenceIndex();
export const getEnemyOccurrenceArtifact = (locale: SearchLocale, id: string) =>
  readJson<unknown>(locale, 'enemy-occurrences', id);
export const getEnhancementComparison = (locale: SearchLocale, id: string) =>
  readJson<EnhancementComparison>(locale, 'enhancement-comparisons', `${id}.json`);
let teamRecommendations: Promise<CharacterTeamRecommendations> | undefined;
export const getCharacterTeamRecommendations = () =>
  (teamRecommendations ??= readRootJson<CharacterTeamRecommendations>(
    TEAM_RECOMMENDATIONS_ARTIFACT
  ));
export const getPublicSiteVersion = async (): Promise<PublicSiteVersion> => {
  const manifest = await getManifest();
  return { gameVersion: manifest.gameVersion, dataRevision: manifest.dataRevision.slice(0, 8) };
};
export const getHomepageVersionData = (locale: SearchLocale) =>
  readJson<HomepageVersionData>(locale, 'homepage.json');
export const getCatalog = (locale: SearchLocale, category: CategorySlug) =>
  readJson<CatalogEntry[]>(locale, 'catalogs', `${category}.json`);
export const getEnemyCatalog = (locale: SearchLocale) =>
  readJson<EnemyCatalogEntry[]>(locale, 'catalogs', 'enemies.json');
export const getEnemyDetailArtifact = (locale: SearchLocale, templateId: string) =>
  readJson<Enemy>(locale, 'details', 'enemies', `${templateId}.json`);
export const getRelicCatalog = (locale: SearchLocale) =>
  readJson<RelicCatalogEntry[]>(locale, 'catalogs', 'relics.json');
export function getGameLabels(locale: SearchLocale): Promise<GameLabels> {
  if (!import.meta.env.PROD) return readJson<GameLabels>(locale, 'catalogs', 'game-labels.json');
  let labels = gameLabelsCache.get(locale);
  if (!labels) {
    labels = readJson<GameLabels>(locale, 'catalogs', 'game-labels.json');
    gameLabelsCache.set(locale, labels);
  }
  return labels;
}
export const getRelicProperties = (locale: SearchLocale) =>
  readJson<RelicProperty[]>(locale, 'catalogs', 'relic-properties.json');
export const getDetail = (locale: SearchLocale, category: CategorySlug, id: string) =>
  readJson<Record<string, unknown>>(locale, 'details', category, `${id}.json`);
export const getSearchIndex = (locale: SearchLocale) => {
  let cached = searchIndexCache.get(locale);
  if (!cached) {
    cached = readFile(path.join(staticGeneratedRoot, locale, 'search.json'), 'utf8').then(
      (contents) => JSON.parse(contents) as GlobalSearchIndex
    );
    searchIndexCache.set(locale, cached);
  }
  return cached;
};
