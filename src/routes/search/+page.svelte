<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  import * as Empty from '$lib/components/ui/empty';
  import { m } from '$lib/paraglide/messages.js';
  import { afterNavigate, goto } from '$app/navigation';
  import { page } from '$app/stores';
  import CharacterOverviewCard from '$lib/components/character/CharacterOverviewCard.svelte';
  import EnemyOverviewCard from '$lib/components/enemy/EnemyOverviewCard.svelte';
  import LightConeOverviewCard from '$lib/components/light-cone/LightConeOverviewCard.svelte';
  import OverviewGrid from '$lib/components/shared/OverviewGrid.svelte';
  import OverviewHero from '$lib/components/shared/OverviewHero.svelte';
  import RelicOverviewCard from '$lib/components/relic/RelicOverviewCard.svelte';
  import SearchBar from '$lib/components/search/SearchBar.svelte';
  import SearchResultWindow from '$lib/components/search/SearchResultWindow.svelte';
  import SectionHeading from '$lib/components/shared/SectionHeading.svelte';
  import EndgameSearchResults from '$lib/components/endgame/EndgameSearchResults.svelte';
  import {
    getCharacterPreviewUrl,
    getLightConePreviewUrl,
    getRelicSetIconUrl
  } from '$lib/data/visual-assets';
  import { createGlobalSearchService } from '$lib/search/search';
  import { SEARCH_DISPLAY_BATCH, withSearchQuery } from '$lib/search/presentation';
  import { formatDocumentTitle } from '$lib/site';
  import { localizedHref } from '$lib/i18n/routing';
  import type { PageData } from './$types';
  import { useTrailblazerPreference } from '$lib/client/trailblazer-preference';
  import { staticCharacterSearchEntry } from '$lib/search/character-search';
  import { normalizeSearchIdQuery } from '$lib/search/normalization';

  const gameLabels = useGameLabels();

  export let data: PageData;
  const trailblazer = useTrailblazerPreference().state;

  const searchService = createGlobalSearchService(data.searchIndex, {
    characters: data.characters,
    lightCones: data.lightCones,
    relics: data.relics,
    enemies: data.enemies
  });
  let draftQuery = '';
  let appliedQuery = '';
  let results = searchService.search('').results;
  let endgamePending = false;
  let endgameUnavailable = false;
  let searchUnavailable = false;
  let requestSequence = 0;
  const initialLimits = () => ({
    characters: SEARCH_DISPLAY_BATCH,
    lightCones: SEARCH_DISPLAY_BATCH,
    relics: SEARCH_DISPLAY_BATCH,
    enemies: SEARCH_DISPLAY_BATCH
  });
  let limits = initialLimits();
  $: characters = results.characters.flatMap((entry) =>
    staticCharacterSearchEntry(entry, $trailblazer.gender, normalizeSearchIdQuery(appliedQuery))
  );
  $: hasEndgame = Object.values(results.endgame).some((seasons) => seasons.length > 0);
  $: hasResults =
    characters.length ||
    results.lightCones.length ||
    results.relics.length ||
    results.enemies.length ||
    hasEndgame;

  afterNavigate(({ to }) => {
    const nextQuery = to?.url.searchParams.get('q')?.trim() ?? '';
    if (nextQuery === appliedQuery) return;
    appliedQuery = nextQuery;
    draftQuery = nextQuery;
    void applyQuery(nextQuery);
  });

  async function applyQuery(query: string) {
    const request = ++requestSequence;
    limits = initialLimits();
    const snapshot = searchService.search(query);
    results = snapshot.results;
    searchUnavailable = snapshot.unavailable;
    endgameUnavailable = false;
    endgamePending = snapshot.endgameMatches.length > 0;
    if (!snapshot.endgameMatches.length) return;
    const expanded = await searchService.expandEndgame(snapshot.endgameMatches);
    if (request !== requestSequence) return;
    results = { ...results, endgame: expanded.results };
    endgameUnavailable = expanded.unavailable;
    endgamePending = false;
  }

  async function submitSearch() {
    const nextQuery = draftQuery.trim();
    if (nextQuery === appliedQuery) {
      draftQuery = nextQuery;
      if (endgameUnavailable || searchUnavailable) await applyQuery(nextQuery);
      return;
    }
    await goto(withSearchQuery($page.url, nextQuery), { noScroll: true, keepFocus: true });
  }
</script>

<svelte:head>
  <title>{formatDocumentTitle(m.search_hero_title())}</title>
  <meta
    name="description"
    content={m.search_meta_description($gameLabels.terms, { locale: data.locale })}
  />
</svelte:head>

<OverviewHero
  eyebrow={m.search_eyebrow()}
  title={m.search_hero_title()}
  description={m.search_hero_description($gameLabels.terms, { locale: data.locale })}
/>

<div class="search-page-control mb-10">
  <SearchBar
    id="search-page-query"
    label={m.search_input_label()}
    placeholder={m.search_input_placeholder()}
    bind:value={draftQuery}
    onSubmit={submitSearch}
  />
</div>

{#if appliedQuery && (hasResults || endgameUnavailable || searchUnavailable)}
  <div class="search-result-groups grid gap-12" aria-live="polite">
    {#if characters.length}
      <section class="search-result-section" aria-labelledby="search-results-characters">
        <SectionHeading level={1} id="search-results-characters"
          >{$gameLabels.terms.characters}</SectionHeading
        >
        <OverviewGrid variant="character">
          {#each characters.slice(0, limits.characters) as result (result.id)}
            <CharacterOverviewCard
              entry={result}
              href={localizedHref(`/characters/${result.id}`)}
              imageUrl={getCharacterPreviewUrl(result.id)}
              density="compact"
            />
          {/each}
        </OverviewGrid>
        <SearchResultWindow
          shown={limits.characters}
          total={characters.length}
          onLoadMore={() => (limits.characters += SEARCH_DISPLAY_BATCH)}
        />
      </section>
    {/if}

    {#if results.lightCones.length}
      <section class="search-result-section" aria-labelledby="search-results-light-cones">
        <SectionHeading level={1} id="search-results-light-cones"
          >{$gameLabels.terms.lightCones}</SectionHeading
        >
        <OverviewGrid>
          {#each results.lightCones.slice(0, limits.lightCones) as result (result.id)}
            <LightConeOverviewCard
              entry={result}
              href={localizedHref(`/light-cones/${result.id}`)}
              imageUrl={getLightConePreviewUrl(result.id)}
            />
          {/each}
        </OverviewGrid>
        <SearchResultWindow
          shown={limits.lightCones}
          total={results.lightCones.length}
          onLoadMore={() => (limits.lightCones += SEARCH_DISPLAY_BATCH)}
        />
      </section>
    {/if}

    {#if results.relics.length}
      <section class="search-result-section" aria-labelledby="search-results-relics">
        <SectionHeading level={1} id="search-results-relics"
          >{$gameLabels.terms.relics}</SectionHeading
        >
        <OverviewGrid variant="compact">
          {#each results.relics.slice(0, limits.relics) as result (result.id)}
            <RelicOverviewCard
              entry={result}
              href={localizedHref(`/relics/${result.id}`)}
              imageUrl={getRelicSetIconUrl(result.id)}
            />
          {/each}
        </OverviewGrid>
        <SearchResultWindow
          shown={limits.relics}
          total={results.relics.length}
          onLoadMore={() => (limits.relics += SEARCH_DISPLAY_BATCH)}
        />
      </section>
    {/if}

    {#if results.enemies.length}
      <section class="search-result-section" aria-labelledby="search-results-enemies">
        <SectionHeading level={1} id="search-results-enemies"
          >{$gameLabels.terms.enemyCreatures}</SectionHeading
        >
        <OverviewGrid>
          {#each results.enemies.slice(0, limits.enemies) as { entry, variant } (entry.id)}
            <EnemyOverviewCard {entry} {variant} imageUrl={data.enemyPortraits[entry.id]} />
          {/each}
        </OverviewGrid>
        <SearchResultWindow
          shown={limits.enemies}
          total={results.enemies.length}
          onLoadMore={() => (limits.enemies += SEARCH_DISPLAY_BATCH)}
        />
      </section>
    {/if}

    {#if hasEndgame}
      <section class="search-result-section" aria-labelledby="search-results-endgame">
        <SectionHeading level={1} id="search-results-endgame"
          >{$gameLabels.terms.treasuresLightward}</SectionHeading
        >
        <EndgameSearchResults
          results={results.endgame}
          encounterMetadata={data.encounterMetadata}
          locale={data.searchIndex.locale}
        />
      </section>
    {/if}
    {#if searchUnavailable}
      <p class="search-data-unavailable text-muted-foreground m-0 text-center" role="status">
        {m.search_data_unavailable()}
      </p>
    {/if}
    {#if endgameUnavailable}
      <p class="search-data-unavailable text-muted-foreground m-0 text-center" role="status">
        {m.search_endgame_unavailable({ endgame: $gameLabels.terms.treasuresLightward })}
      </p>
    {/if}
  </div>
{:else if appliedQuery && !endgamePending}
  <Empty.Root
    tag="section"
    class="search-empty border-border mx-auto my-12 block flex-none rounded-xl border px-8 py-16 text-wrap md:px-8 md:py-16 [&_p]:mx-auto [&_p]:mt-0 [&_p]:mb-6"
    aria-live="polite"
  >
    <h2>{m.search_empty_title({ query: appliedQuery })}</h2>
    <p>{m.search_empty_description()}</p>
  </Empty.Root>
{:else}
  <section class="search-start py-12 text-center [&_p]:mb-0">
    <h2>{m.search_start_title()}</h2>
    <p>
      {m.search_start_description(
        { enemyCreatures: $gameLabels.terms.enemyCreatures },
        { locale: data.locale }
      )}
    </p>
  </section>
{/if}
