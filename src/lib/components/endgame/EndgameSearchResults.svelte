<script lang="ts">
  import SearchResultWindow from '$lib/components/search/SearchResultWindow.svelte';
  import SectionHeading from '$lib/components/shared/SectionHeading.svelte';
  import type { EndgameMode } from '$lib/domain/endgame';
  import { ENDGAME_MODES } from '$lib/domain/endgame-view';
  import type { SearchLocale } from '$lib/domain/search-index';
  import { getEndgameModeCopy } from '$lib/i18n/endgame';
  import { m } from '$lib/paraglide/messages.js';
  import { endgameSearchSeasonsForMode, type EndgameSearchResults } from '$lib/search/endgame';
  import {
    SEARCH_DISPLAY_BATCH,
    windowEndgameSeasons,
    type EndgameSearchSeasonMetadata
  } from '$lib/search/presentation';
  import EndgameOccurrencePeriod from './EndgameOccurrencePeriod.svelte';

  export let results: EndgameSearchResults;
  export let encounterMetadata: Record<string, EndgameSearchSeasonMetadata>;
  export let locale: SearchLocale;

  let limits: Partial<Record<EndgameMode, number>> = {};
  $: modes = ENDGAME_MODES.map((mode) => {
    const limit = limits[mode] ?? SEARCH_DISPLAY_BATCH;
    const seasons = endgameSearchSeasonsForMode(results, mode);
    return {
      mode,
      limit,
      total: seasons.reduce((count, { enemies }) => count + enemies.length, 0),
      seasons: windowEndgameSeasons(seasons, limit)
    };
  }).filter(({ total }) => total > 0);
</script>

<section aria-labelledby="endgame-search-occurrences" class="grid min-w-0 gap-3">
  <SectionHeading id="endgame-search-occurrences">
    {m.endgame_search_occurrences({}, { locale })}
  </SectionHeading>
  {#each modes as { mode, limit, total, seasons } (mode)}
    <section aria-labelledby={`endgame-search-occurrences-${mode}`} class="grid min-w-0 gap-6">
      <SectionHeading level={2} id={`endgame-search-occurrences-${mode}`}>
        {getEndgameModeCopy(mode, locale).label}
      </SectionHeading>
      {#each seasons as { period, enemies } (period.groupId)}
        <EndgameOccurrencePeriod
          {mode}
          {period}
          {enemies}
          {locale}
          metadata={encounterMetadata[`${mode}:${period.groupId}`]}
        />
      {/each}
      <SearchResultWindow
        shown={limit}
        {total}
        onLoadMore={() => (limits = { ...limits, [mode]: limit + SEARCH_DISPLAY_BATCH })}
      />
    </section>
  {/each}
</section>
