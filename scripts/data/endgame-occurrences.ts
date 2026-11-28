import type {
  EndgameModeDataset,
  EndgameStage,
  EnemyOccurrence
} from '../../src/lib/domain/endgame.js';

interface Placement {
  stage: EndgameStage;
  enemy: EnemyOccurrence;
  waveId: number;
  monsterGroupId?: number;
  position: number;
}

export function* stagePlacements(stage: EndgameStage): Generator<Placement> {
  const model = stage.waveModel;
  if (model.kind === 'fixed') {
    for (const wave of model.waves)
      for (const [position, enemy] of wave.enemies.entries())
        yield { stage, enemy, waveId: wave.wave, position };
  } else {
    for (const wave of model.waves)
      for (const spawn of wave.monsterGroups)
        for (const [position, enemy] of spawn.orderedEnemies.entries())
          yield {
            stage,
            enemy,
            waveId: wave.waveId,
            monsterGroupId: spawn.monsterGroupId,
            position
          };
  }
}

export function* endgamePlacements(dataset: EndgameModeDataset): Generator<Placement> {
  for (const group of dataset.groups)
    for (const encounter of group.encounters)
      for (const battle of encounter.battles)
        for (const stage of battle.stages) yield* stagePlacements(stage);
}
