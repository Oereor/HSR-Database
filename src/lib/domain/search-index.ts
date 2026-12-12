import type { EndgameMode, EndgameModeDataset } from './endgame.js';
import type { EndgameEnemyGridItem, EndgamePeriodMetadata } from './endgame-view.js';
import {
  collectEndgameOccurrences,
  endgameOccurrenceLocatorKey,
  type EndgameOccurrenceReference
} from './endgame-occurrences.js';
export {
  endgameOccurrenceLocatorKey,
  type EndgameOccurrenceLocator,
  type EndgameOccurrenceOrder,
  type EndgameOccurrenceReference
} from './endgame-occurrences.js';
import type { SearchDocumentBundle } from '../search/documents.js';
export { SEARCH_DOCUMENT_SCHEMA_VERSION as GLOBAL_SEARCH_SCHEMA_VERSION } from '../search/documents.js';

export type SearchLocale = 'zh-CN' | 'en';

export interface EndgameSearchTargetEntry {
  id: string;
  name: string;
  occurrences: EndgameOccurrenceReference[];
}

export interface GlobalSearchIndex extends SearchDocumentBundle {
  locale: SearchLocale;
  endgameTargets: EndgameSearchTargetEntry[];
}

export interface EndgameOccurrenceShardPeriod {
  mode: EndgameMode;
  period: EndgamePeriodMetadata;
}

export interface EndgameOccurrenceShard {
  schemaVersion: 4;
  locale: SearchLocale;
  target: { kind: 'endgame'; id: string };
  periods: EndgameOccurrenceShardPeriod[];
  occurrences: Record<string, EndgameEnemyGridItem>;
}

export function collectEndgameSearchOccurrences(datasets: Record<EndgameMode, EndgameModeDataset>) {
  return collectEndgameOccurrences(datasets).map(({ occurrence, reference }) => ({
    occurrence,
    reference
  }));
}

export function collectEndgameSearchTargets(
  datasets: Record<EndgameMode, EndgameModeDataset>,
  namesByTemplateId: ReadonlyMap<string, string>
): EndgameSearchTargetEntry[] {
  const byTemplate = new Map<string, EndgameSearchTargetEntry>();
  for (const { occurrence, reference } of collectEndgameSearchOccurrences(datasets)) {
    const id = String(occurrence.monsterTemplateId);
    const name = namesByTemplateId.get(id)?.trim();
    if (!name)
      throw new Error(
        `Missing projected Enemy name for Endgame template ${id}: ${endgameOccurrenceLocatorKey(reference.locator)}`
      );
    let entry = byTemplate.get(id);
    if (!entry) {
      entry = { id, name, occurrences: [] };
      byTemplate.set(id, entry);
    } else if (entry.name !== name) {
      throw new Error(`Inconsistent projected Enemy name for Endgame template ${id}`);
    }
    entry.occurrences.push(reference);
  }
  return [...byTemplate.values()].sort((a, b) => Number(a.id) - Number(b.id));
}
