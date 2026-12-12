import type { EndgameMode } from './endgame.js';
import { ENDGAME_MODES } from './endgame-view.js';

export function readOccurrenceModes(params: URLSearchParams): Set<EndgameMode> {
  const requested = new Set(params.getAll('mode'));
  return new Set(ENDGAME_MODES.filter((mode) => requested.has(mode)));
}

export function toggleOccurrenceMode(
  selected: ReadonlySet<EndgameMode>,
  mode: EndgameMode | undefined
): Set<EndgameMode> {
  const next = new Set(selected);
  if (mode === undefined) next.clear();
  else if (next.has(mode)) next.delete(mode);
  else next.add(mode);
  return next;
}

export function writeOccurrenceModes(url: URL, selected: ReadonlySet<EndgameMode>): URL {
  const next = new URL(url);
  next.searchParams.delete('mode');
  for (const mode of ENDGAME_MODES) {
    if (selected.has(mode)) next.searchParams.append('mode', mode);
  }
  return next;
}

export function matchesOccurrenceMode(selected: ReadonlySet<EndgameMode>, mode: EndgameMode) {
  return !selected.size || selected.has(mode);
}
