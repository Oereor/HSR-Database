import type { EndgameSeasonMetadata } from '../domain/endgame-occurrences.js';
import type { EndgameEncounter, EndgameGroup, EndgameMode } from '../domain/endgame.js';
import type { EndgamePeriodPresentation } from '../domain/endgame-view.js';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

const copy = {
  moc: (locale?: Locale) => ({
    label: m.endgame_mode_moc({}, locale ? { locale } : undefined),
    shortLabel: m.endgame_mode_moc_short({}, locale ? { locale } : undefined),
    description: m.endgame_mode_moc_description({}, locale ? { locale } : undefined)
  }),
  pf: (locale?: Locale) => ({
    label: m.endgame_mode_pf({}, locale ? { locale } : undefined),
    shortLabel: m.endgame_mode_pf_short({}, locale ? { locale } : undefined),
    description: m.endgame_mode_pf_description({}, locale ? { locale } : undefined)
  }),
  as: (locale?: Locale) => ({
    label: m.endgame_mode_as({}, locale ? { locale } : undefined),
    shortLabel: m.endgame_mode_as_short({}, locale ? { locale } : undefined),
    description: m.endgame_mode_as_description({}, locale ? { locale } : undefined)
  }),
  aa: (locale?: Locale) => ({
    label: m.endgame_mode_aa({}, locale ? { locale } : undefined),
    shortLabel: m.endgame_mode_aa_short({}, locale ? { locale } : undefined),
    description: m.endgame_mode_aa_description({}, locale ? { locale } : undefined)
  })
} satisfies Record<
  EndgameMode,
  (locale?: Locale) => { label: string; shortLabel: string; description: string }
>;

const fallbackLabels = {
  'zh-CN': {
    moc: m.endgame_mode_moc,
    pf: m.endgame_mode_pf,
    as: m.endgame_mode_as,
    aa: m.endgame_mode_aa
  },
  en: {
    moc: m.endgame_mode_moc_short,
    pf: m.endgame_mode_pf_short,
    as: m.endgame_mode_as_short,
    aa: m.endgame_mode_aa_short
  }
} as const;

export const getEndgameModeCopy = (mode: EndgameMode, locale?: Locale) => copy[mode](locale);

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
  locale: Locale
): string {
  const options = { locale } as const;
  const modeLabel = fallbackLabels[locale][mode]({}, options);
  return m.endgame_period_fallback_name({ mode: modeLabel, id: groupId }, options);
}

export function getEndgamePeriodPresentation(locale: Locale): EndgamePeriodPresentation {
  return {
    groupName: (mode, groupId) => getEndgamePeriodFallbackName(mode, groupId, locale)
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
