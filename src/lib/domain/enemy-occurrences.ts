import type { SearchLocale } from './search-index.js';
import { supportsEndgameSummons } from './endgame.js';
import {
  ENDGAME_MODES,
  parseEndgameSchedule,
  type EndgameEnemyCardView,
  type EndgamePeriodMetadata
} from './endgame-view.js';
import {
  endgameOccurrenceLocatorKey,
  type EndgameOccurrenceReference,
  type EndgameSeasonMetadata
} from './endgame-occurrences.js';

export const ENEMY_OCCURRENCE_SCHEMA_VERSION = 1 as const;

/** The locator and order always address a card on the stage, even for a summoned target. */
export type EnemyOccurrenceRow = EndgameOccurrenceReference & {
  level: number;
  occurrence: EndgameEnemyCardView;
} & (
    | { kind: 'direct' }
    | {
        kind: 'summoned';
        host: { monsterId: number; monsterTemplateId: number; name: string };
        targetOrder: number;
      }
  );

export interface EnemyOccurrenceShard {
  schemaVersion: typeof ENEMY_OCCURRENCE_SCHEMA_VERSION;
  locale: SearchLocale;
  templateId: string;
  periods: Record<string, EndgamePeriodMetadata>;
  encounters: Record<string, EndgameSeasonMetadata>;
  variants: Record<string, EnemyOccurrenceRow[]>;
}

export function enemyOccurrenceKey(row: EnemyOccurrenceRow): string {
  const locator = endgameOccurrenceLocatorKey(row.locator);
  return row.kind === 'direct'
    ? `direct:${locator}`
    : `summoned:${locator}:${row.occurrence.monsterId}`;
}

function periodStart(period: EndgamePeriodMetadata): number {
  return period.schedule ? parseEndgameSchedule(period.schedule.begin) : -Infinity;
}

export function compareEnemyOccurrences(
  a: EnemyOccurrenceRow,
  b: EnemyOccurrenceRow,
  periods: EnemyOccurrenceShard['periods']
): number {
  const x = a.locator,
    y = b.locator;
  if (x.mode !== y.mode) return ENDGAME_MODES.indexOf(x.mode) - ENDGAME_MODES.indexOf(y.mode);
  if (x.groupId !== y.groupId)
    return (
      periodStart(periods[`${y.mode}:${y.groupId}`]) -
        periodStart(periods[`${x.mode}:${x.groupId}`]) || y.groupId - x.groupId
    );
  return (
    a.order.encounter - b.order.encounter ||
    a.order.battle - b.order.battle ||
    a.order.stage - b.order.stage ||
    a.order.wave - b.order.wave ||
    Number(a.kind === 'summoned') - Number(b.kind === 'summoned') ||
    a.order.card - b.order.card ||
    (a.kind === 'summoned' && b.kind === 'summoned' ? a.targetOrder - b.targetOrder : 0)
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function positive(n: number): boolean {
  return Number.isSafeInteger(n) && n > 0;
}

function validCard(card: EndgameEnemyCardView, templateId: string, monsterId: string) {
  return (
    card?.monsterId === Number(monsterId) &&
    card.monsterTemplateId === Number(templateId) &&
    typeof card.name === 'string' &&
    typeof card.identity === 'string' &&
    (card.portraitUrl === undefined || typeof card.portraitUrl === 'string') &&
    Array.isArray(card.weaknesses) &&
    card.weaknesses.every((w) => typeof w?.element === 'string' && typeof w.name === 'string') &&
    new Set(card.weaknesses.map((w) => w.element)).size === card.weaknesses.length &&
    typeof card.speed?.rounded === 'string' &&
    typeof card.toughness?.roundedPerBar === 'string' &&
    typeof card.hp?.roundedPerBar === 'string' &&
    (card.hp.display === 'plain' ||
      (card.hp.display === 'shared' &&
        card.hp.exactPerBar === undefined &&
        card.hp.phases === undefined) ||
      ((card.hp.display === 'phases' || card.hp.display === 'uniform') &&
        Array.isArray(card.hp.phases) &&
        card.hp.phases.length > 1 &&
        card.hp.phases.every((p) => positive(p?.phase) && typeof p.rounded === 'string') &&
        new Set(card.hp.phases.map((p) => p.phase)).size === card.hp.phases.length)) &&
    !('summonTargets' in card)
  );
}

function validReference(row: EnemyOccurrenceRow, shard: EnemyOccurrenceShard) {
  const { locator: l, order, occurrence } = row;
  const season = `${l.mode}:${l.groupId}`;
  const period = shard.periods[season];
  const encounter = shard.encounters[season]?.[l.encounterId];
  const counts = encounter?.waveCountsBySlot?.[l.battleSlot];
  if (
    !ENDGAME_MODES.includes(l.mode) ||
    !positive(l.groupId) ||
    !positive(l.battleSlot) ||
    !positive(l.stageId) ||
    !positive(l.monsterId) ||
    typeof l.encounterId !== 'string' ||
    !l.encounterId ||
    !order ||
    ![order.encounter, order.battle, order.stage, order.wave, order.card].every(
      (x) => Number.isSafeInteger(x) && x >= 0
    ) ||
    !positive(row.level) ||
    period?.groupId !== l.groupId ||
    typeof period.name !== 'string' ||
    !positive(period.encounterCount) ||
    order.encounter >= period.encounterCount ||
    typeof encounter?.label !== 'string' ||
    !Array.isArray(counts) ||
    !positive(counts[order.stage]) ||
    order.wave >= counts[order.stage] ||
    !(l.wave?.kind === 'fixed'
      ? positive(l.wave.number)
      : l.wave?.kind === 'spawn-sequence' && positive(l.wave.infiniteWaveId))
  )
    return false;

  if (row.kind === 'direct')
    return (
      !('host' in row) &&
      !('targetOrder' in row) &&
      l.monsterId === occurrence.monsterId &&
      occurrence.hp.display !== 'shared' &&
      (occurrence.count === undefined ||
        (l.wave.kind === 'fixed' && positive(occurrence.count) && occurrence.count > 1))
    );

  return (
    row.kind === 'summoned' &&
    supportsEndgameSummons(l.mode, l.wave.kind) &&
    occurrence.count === undefined &&
    row.host?.monsterId === l.monsterId &&
    positive(row.host.monsterTemplateId) &&
    typeof row.host.name === 'string' &&
    Number.isSafeInteger(row.targetOrder) &&
    row.targetOrder >= 0
  );
}

/** Validate the entire template before any variant can reuse the cached response. */
export function assertEnemyOccurrenceShard(
  value: unknown,
  locale: SearchLocale,
  templateId: string,
  monsterIds: readonly string[]
): asserts value is EnemyOccurrenceShard {
  const id = `${locale}:${templateId}`;
  if (
    !record(value) ||
    value.schemaVersion !== ENEMY_OCCURRENCE_SCHEMA_VERSION ||
    value.locale !== locale ||
    value.templateId !== templateId ||
    !record(value.variants) ||
    !record(value.periods) ||
    !record(value.encounters) ||
    !monsterIds.length ||
    Object.keys(value.variants).length !== monsterIds.length
  )
    throw new Error(`Enemy occurrence shard identity or inventory mismatch: ${id}`);
  const shard = value as unknown as EnemyOccurrenceShard;
  const seen = new Set<string>();
  for (const monsterId of monsterIds) {
    const rows = shard.variants[monsterId];
    if (!Array.isArray(rows) || !rows.length)
      throw new Error(`Missing enemy occurrence variant: ${id}:${monsterId}`);
    for (const [i, row] of rows.entries()) {
      if (
        !row?.locator ||
        !validCard(row.occurrence, templateId, monsterId) ||
        !validReference(row, shard)
      )
        throw new Error(
          `Invalid enemy occurrence: ${id}:${monsterId}[${i}] ${JSON.stringify(row?.locator)}`
        );
      const key = enemyOccurrenceKey(row);
      if (seen.has(key)) throw new Error(`Duplicate enemy occurrence: ${id}:${monsterId} ${key}`);
      seen.add(key);
      if (i && compareEnemyOccurrences(rows[i - 1], row, shard.periods) > 0)
        throw new Error(`Unsorted enemy occurrence: ${id}:${monsterId} ${key}`);
    }
  }
}
