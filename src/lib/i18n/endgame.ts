import type { EndgameSeasonMetadata } from '../domain/endgame-occurrences.js';
import type { EndgameEncounter, EndgameGroup, EndgameMode } from '../domain/endgame.js';
import type { GameLabels } from '../domain/game-labels.js';
import type { EndgamePeriodPresentation, EndgamePeriodStatus } from '../domain/endgame-view.js';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

const descriptions = {
  moc: m.endgame_mode_moc_description,
  pf: m.endgame_mode_pf_description,
  as: m.endgame_mode_as_description,
  aa: m.endgame_mode_aa_description
};

const shortLabels = {
  moc: m.endgame_mode_moc_short,
  pf: m.endgame_mode_pf_short,
  as: m.endgame_mode_as_short,
  aa: m.endgame_mode_aa_short
};

export const endgamePeriodStatusMessage = {
  current: m.endgame_period_current,
  upcoming: m.endgame_period_upcoming,
  historical: m.endgame_period_historical,
  unknown: m.endgame_period_unknown
} satisfies Record<EndgamePeriodStatus, typeof m.endgame_period_current>;

export function getEndgameModeCopy(
  mode: EndgameMode,
  locale: Locale,
  labels: GameLabels['endgameModes']
) {
  return { label: labels[mode], description: descriptions[mode]({}, { locale }) };
}

export function getEndgameSearchEncounterLabel(
  mode: EndgameMode,
  { id, name, ordinal, variant }: EndgameEncounter,
  locale: Locale,
  useName = true
): string {
  const options = { locale };
  const number = ordinal ?? id;
  if (mode === 'moc')
    return ordinal === undefined && name && useName
      ? name
      : m.endgame_local_stage_current({ label: number }, options);
  if (mode === 'pf') return m.endgame_local_difficulty_label({ number }, options);
  // AS names can repeat the season name. The occurrence heading already includes it.
  if (mode === 'as' && ordinal !== undefined)
    return m.endgame_local_difficulty_label({ number: String(ordinal).padStart(2, '0') }, options);
  if (name && useName) return name;
  if (mode === 'as') return m.endgame_local_difficulty_label({ number }, options);
  if (variant === 'preliminary') return m.endgame_search_knight({ number }, options);
  if (variant === 'boss-normal') return m.endgame_search_king({}, options);
  if (variant === 'boss-hard') return m.endgame_search_ruinous_king({}, options);
  return m.endgame_local_stage_current({ label: number }, options);
}

export function getEndgamePeriodFallbackName(
  mode: EndgameMode,
  groupId: number,
  locale: Locale,
  labels: GameLabels['endgameModes']
): string {
  const options = { locale } as const;
  const modeLabel = locale === 'en' ? shortLabels[mode]({}, options) : labels[mode];
  return m.endgame_period_fallback_name({ mode: modeLabel, id: groupId }, options);
}

export function getEndgamePeriodPresentation(
  locale: Locale,
  labels: GameLabels['endgameModes']
): EndgamePeriodPresentation {
  return {
    groupName: (mode, groupId) => getEndgamePeriodFallbackName(mode, groupId, locale, labels)
  };
}

/** Derive labels and positions from every sibling, even for partially matched encounters. */
export function getEndgameEncounterMetadata(
  { mode, encounters }: EndgameGroup,
  locale: Locale
): EndgameSeasonMetadata {
  return Object.fromEntries(
    encounters.map((encounter) => [
      encounter.id,
      {
        label: getEndgameSearchEncounterLabel(
          mode,
          encounter,
          locale,
          !encounters.some((other) => other !== encounter && other.name === encounter.name)
        ),
        waveCountsBySlot: Object.fromEntries(
          encounter.battles.map(({ slot, stages }) => [
            slot,
            stages.map(({ waveModel }) => waveModel.waves.length)
          ])
        )
      }
    ])
  );
}
