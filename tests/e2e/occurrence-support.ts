import type { EndgameOccurrenceReference } from '../../src/lib/domain/endgame-occurrences';

export function nodeKey({ locator: l }: EndgameOccurrenceReference) {
  return JSON.stringify([l.mode, l.groupId, l.encounterId, l.battleSlot]);
}
