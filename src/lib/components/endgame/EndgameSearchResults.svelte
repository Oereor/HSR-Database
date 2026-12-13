<script lang="ts">
  import { ENDGAME_MODES } from '$lib/domain/endgame-view';
  import type { EndgameSeasonMetadata } from '$lib/domain/endgame-occurrences';
  import type { SearchLocale } from '$lib/domain/search-index';
  import { endgameSearchSeasonsForMode, type EndgameSearchResults } from '$lib/search/endgame';
  import EndgameOccurrenceResults from './EndgameOccurrenceResults.svelte';

  export let results: EndgameSearchResults;
  export let encounterMetadata: Record<string, EndgameSeasonMetadata>;
  export let locale: SearchLocale;

  $: seasons = ENDGAME_MODES.flatMap((mode) =>
    endgameSearchSeasonsForMode(results, mode).map(({ period, enemies }) => ({
      mode,
      period,
      enemies,
      metadata: encounterMetadata[`${mode}:${period.groupId}`] ?? {}
    }))
  );
</script>

<EndgameOccurrenceResults {seasons} {locale} />
