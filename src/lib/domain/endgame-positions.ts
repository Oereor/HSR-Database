import type { EndgameMode } from './endgame.js';
import {
  ENDGAME_MODES,
  parseEndgameSchedule,
  type EndgameEnemyGridItem,
  type EndgamePeriodMetadata
} from './endgame-view.js';
import type {
  EndgameOccurrenceReference,
  EndgameEncounterMetadata,
  EndgameSeasonMetadata
} from './endgame-occurrences.js';

export interface LocatedEnemy extends EndgameOccurrenceReference, EndgameEnemyGridItem {
  host?: { monsterId: number; name: string };
}

export interface OccurrenceSeason {
  mode: EndgameMode;
  period: EndgamePeriodMetadata;
  enemies: LocatedEnemy[];
  metadata: EndgameSeasonMetadata;
}

interface EncounterPosition {
  key: string;
  stage?: number;
  wave?: number;
  directCards: LocatedEnemy[];
  summonedGroups: { host: NonNullable<LocatedEnemy['host']>; cards: LocatedEnemy[] }[];
}

export interface OccurrenceNodeGroup {
  key: string;
  mode: EndgameMode;
  period: EndgamePeriodMetadata;
  encounterId: string;
  encounterLabel?: string;
  battleSlot: number;
  anchorSlot?: number;
  node?: number;
  positions: EncounterPosition[];
}

function positionLabels(
  { locator, order }: LocatedEnemy,
  info: EndgameEncounterMetadata | undefined
): Pick<EncounterPosition, 'stage' | 'wave'> {
  const { battleSlot, mode } = locator;
  const stageCounts = info?.waveCountsBySlot[battleSlot];
  const waveCount = stageCounts?.[order.stage];
  if (!info || !stageCounts || waveCount === undefined || order.wave >= waveCount)
    return { stage: order.stage + 1, wave: order.wave + 1 };

  if (mode === 'as') {
    return {
      stage: stageCounts.length > 1 ? order.stage + 1 : undefined,
      wave: waveCount > 1 ? order.wave + 1 : undefined
    };
  }

  // The detail page numbers the waves continuously across all stages in a node.
  const totalWaves = stageCounts.reduce((total, count) => total + count, 0);
  const precedingWaves = stageCounts
    .slice(0, order.stage)
    .reduce((total, count) => total + count, 0);
  return { wave: totalWaves > 1 ? precedingWaves + order.wave + 1 : undefined };
}

function groupPositions(enemies: LocatedEnemy[], info: EndgameEncounterMetadata | undefined) {
  const positions = new Map<string, EncounterPosition>();
  // Sort a private bucket. Stable card order preserves each host's declaration order.
  enemies.sort(
    ({ order: a }, { order: b }) => a.stage - b.stage || a.wave - b.wave || a.card - b.card
  );
  for (const enemy of enemies) {
    const { stageId, wave } = enemy.locator;
    const key = JSON.stringify([
      stageId,
      enemy.order.stage,
      wave.kind,
      wave.kind === 'fixed' ? wave.number : wave.infiniteWaveId
    ]);
    let position = positions.get(key);
    if (!position) {
      position = { key, ...positionLabels(enemy, info), directCards: [], summonedGroups: [] };
      positions.set(key, position);
    }
    const host = enemy.host;
    if (!host) position.directCards.push(enemy);
    else {
      // The parent keys already identify the full host locator except for its MonsterID.
      const group = position.summonedGroups.find((g) => g.host.monsterId === host.monsterId);
      if (group) group.cards.push(enemy);
      else position.summonedGroups.push({ host, cards: [enemy] });
    }
  }
  return [...positions.values()];
}

/** Filter seasons first and window only the complete nodes returned here. */
export function groupOccurrenceNodes(seasons: OccurrenceSeason[]): OccurrenceNodeGroup[] {
  const nodes = new Map<string, { season: OccurrenceSeason; enemies: LocatedEnemy[] }>();
  for (const season of seasons) {
    for (const enemy of season.enemies) {
      const { mode, groupId, encounterId, battleSlot } = enemy.locator;
      const key = JSON.stringify([mode, groupId, encounterId, battleSlot]);
      const bucket = nodes.get(key);
      if (bucket) bucket.enemies.push(enemy);
      else nodes.set(key, { season, enemies: [enemy] });
    }
  }
  const ordered = Array.from(nodes, ([key, { season, enemies }]) => ({
    key,
    season,
    enemies,
    order: enemies[0].order,
    start: season.period.schedule ? parseEndgameSchedule(season.period.schedule.begin) : -Infinity
  }));
  ordered.sort(
    (a, b) =>
      b.start - a.start ||
      ENDGAME_MODES.indexOf(a.season.mode) - ENDGAME_MODES.indexOf(b.season.mode) ||
      b.season.period.groupId - a.season.period.groupId ||
      a.order.encounter - b.order.encounter ||
      a.order.battle - b.order.battle
  );
  return ordered.map(({ key, season: { mode, period, metadata }, enemies }) => {
    const { encounterId, battleSlot } = enemies[0].locator;
    const info = metadata[encounterId];
    return {
      key,
      mode,
      period,
      encounterId,
      battleSlot,
      anchorSlot: mode !== 'aa' && info?.waveCountsBySlot[battleSlot] ? battleSlot : undefined,
      encounterLabel: info?.label,
      node: !info || Object.keys(info.waveCountsBySlot).length > 1 ? battleSlot : undefined,
      positions: groupPositions(enemies, info)
    };
  });
}
