import type { EndgameEnemyGridItem } from './endgame-view.js';
import type {
  EndgameOccurrenceReference,
  EndgameEncounterMetadata,
  EndgameSeasonMetadata
} from './endgame-occurrences.js';

export interface LocatedEnemy extends EndgameOccurrenceReference, EndgameEnemyGridItem {
  host?: { monsterId: number; name: string };
}

interface EncounterPosition {
  key: string;
  node?: number;
  stage?: number;
  wave?: number;
  enemies: LocatedEnemy[];
}

interface Encounter {
  id: string;
  positions: Map<string, EncounterPosition>;
}

function positionLabels(
  { locator, order }: LocatedEnemy,
  info: EndgameEncounterMetadata | undefined
): Pick<EncounterPosition, 'node' | 'stage' | 'wave'> {
  const { battleSlot, mode } = locator;
  const stageCounts = info?.waveCountsBySlot[battleSlot];
  const waveCount = stageCounts?.[order.stage];
  if (!info || !stageCounts || waveCount === undefined || order.wave >= waveCount)
    return { node: battleSlot, stage: order.stage + 1, wave: order.wave + 1 };

  const node = Object.keys(info.waveCountsBySlot).length > 1 ? battleSlot : undefined;
  if (mode === 'as') {
    return {
      node,
      stage: stageCounts.length > 1 ? order.stage + 1 : undefined,
      wave: waveCount > 1 ? order.wave + 1 : undefined
    };
  }

  // The detail page numbers the waves continuously across all stages in a node.
  const totalWaves = stageCounts.reduce((total, count) => total + count, 0);
  const precedingWaves = stageCounts
    .slice(0, order.stage)
    .reduce((total, count) => total + count, 0);
  return { node, wave: totalWaves > 1 ? precedingWaves + order.wave + 1 : undefined };
}

/** Group an already ordered, windowed season by the same identity used by its detail page. */
export function groupEndgameEncounters(enemies: LocatedEnemy[], metadata?: EndgameSeasonMetadata) {
  const encounters = new Map<string, Encounter>();
  for (const enemy of enemies) {
    const { encounterId, battleSlot, stageId, wave } = enemy.locator;
    const encounter = encounters.get(encounterId) ?? { id: encounterId, positions: new Map() };
    encounters.set(encounterId, encounter);
    // Separate the target's direct appearance and each summoning host at the same position.
    const key = JSON.stringify(
      enemy.host ? [battleSlot, stageId, wave, enemy.host.monsterId] : [battleSlot, stageId, wave]
    );
    const position = encounter.positions.get(key) ?? {
      key,
      ...positionLabels(enemy, metadata?.[encounterId]),
      enemies: []
    };
    position.enemies.push(enemy);
    encounter.positions.set(key, position);
  }
  return [...encounters.values()].map(({ id, positions }) => ({
    id,
    positions: [...positions.values()]
  }));
}
