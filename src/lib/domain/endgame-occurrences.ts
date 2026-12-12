import type {
  EndgameGroup,
  EndgameMode,
  EndgameModeDataset,
  EndgameStage,
  EnemyOccurrence
} from './endgame.js';
import { ENDGAME_MODES, presentedStageWaves } from './endgame-view.js';

export interface EndgameEncounterMetadata {
  label: string;
  waveCountsBySlot: Partial<Record<number, readonly number[]>>;
}

export type EndgameSeasonMetadata = Record<string, EndgameEncounterMetadata>;

export interface EndgameOccurrenceLocator {
  mode: EndgameMode;
  groupId: number;
  encounterId: string;
  battleSlot: number;
  stageId: number;
  wave: { kind: 'fixed'; number: number } | { kind: 'spawn-sequence'; infiniteWaveId: number };
  monsterId: number;
}

export interface EndgameOccurrenceOrder {
  encounter: number;
  battle: number;
  stage: number;
  wave: number;
  card: number;
}

export interface EndgameOccurrenceReference {
  locator: EndgameOccurrenceLocator;
  order: EndgameOccurrenceOrder;
}

export function endgameOccurrenceLocatorKey(locator: EndgameOccurrenceLocator): string {
  return JSON.stringify([
    locator.mode,
    locator.groupId,
    locator.encounterId,
    locator.battleSlot,
    locator.stageId,
    locator.wave.kind,
    locator.wave.kind === 'fixed' ? locator.wave.number : locator.wave.infiniteWaveId,
    locator.monsterId
  ]);
}

/** Enumerate presented cards with stable structural identity and separate display ordering. */
export function collectEndgameOccurrences(
  datasets: Record<EndgameMode, EndgameModeDataset>,
  identify?: (occurrence: EnemyOccurrence) => string
) {
  const entries: Array<{
    group: EndgameGroup;
    stage: EndgameStage;
    count?: number;
    occurrence: EnemyOccurrence;
    reference: EndgameOccurrenceReference;
  }> = [];
  const identities = new Set<string>();
  for (const mode of ENDGAME_MODES) {
    for (const group of [...datasets[mode].groups].sort((a, b) => b.groupId - a.groupId)) {
      group.encounters.forEach((encounter, encounterIndex) =>
        encounter.battles.forEach((battle, battleIndex) =>
          battle.stages.forEach((stage, stageIndex) => {
            const presented = presentedStageWaves(stage, identify);
            presented.forEach((wave, waveIndex) =>
              wave.forEach(({ occurrence, count }, cardIndex) => {
                const locator: EndgameOccurrenceLocator = {
                  mode,
                  groupId: group.groupId,
                  encounterId: encounter.id,
                  battleSlot: battle.slot,
                  stageId: stage.stageId,
                  wave:
                    stage.waveModel.kind === 'fixed'
                      ? { kind: 'fixed', number: stage.waveModel.waves[waveIndex].wave }
                      : {
                          kind: 'spawn-sequence',
                          infiniteWaveId: stage.waveModel.waves[waveIndex].waveId
                        },
                  monsterId: occurrence.monsterId
                };
                const key = endgameOccurrenceLocatorKey(locator);
                if (identities.has(key))
                  throw new Error(`Duplicate presented Endgame occurrence locator: ${key}`);
                identities.add(key);
                entries.push({
                  group,
                  stage,
                  count,
                  occurrence,
                  reference: {
                    locator,
                    order: {
                      encounter: encounterIndex,
                      battle: battleIndex,
                      stage: stageIndex,
                      wave: waveIndex,
                      card: cardIndex
                    }
                  }
                });
              })
            );
          })
        )
      );
    }
  }
  return entries;
}
