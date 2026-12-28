import {
  gameLabelElements,
  gameLabelProperties,
  gameLabelRelicSlots,
  gameLabelSkillCategories,
  gameLabelTerms,
  type GameLabels
} from '../../src/lib/domain/game-labels';
import { ENDGAME_MODES } from '../../src/lib/domain/endgame-view';

export function syntheticGameLabels(prefix = 'fixture'): GameLabels {
  const labels = <Key extends string>(keys: readonly Key[]) =>
    Object.fromEntries(keys.map((key) => [key, `${prefix} ${key}`])) as Record<Key, string>;
  return {
    skillCategories: labels(gameLabelSkillCategories),
    elements: labels(gameLabelElements),
    properties: labels(gameLabelProperties),
    relicSlots: labels(gameLabelRelicSlots),
    relicCategories: labels(['cavern', 'planar'] as const),
    endgameModes: labels(ENDGAME_MODES),
    terms: labels(gameLabelTerms)
  };
}
