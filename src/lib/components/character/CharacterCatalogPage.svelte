<script lang="ts">
  import { getLocale } from '$lib/paraglide/runtime.js';
  import { useGameLabels } from '$lib/i18n/game-labels';
  import { Button } from '$lib/components/ui/button';
  import { m } from '$lib/paraglide/messages.js';
  import { localizedHref, trailingSlashHref } from '$lib/i18n/routing';
  import { page, navigating } from '$app/stores';
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import CharacterOverviewCard from './CharacterOverviewCard.svelte';
  import FilterGroup from '../shared/FilterGroup.svelte';
  import { createOverviewPagination } from '../shared/overview-pagination';
  import OverviewGrid from '../shared/OverviewGrid.svelte';
  import OverviewHero from '../shared/OverviewHero.svelte';
  import OverviewPagination from '../shared/OverviewPagination.svelte';
  import OverviewSearch from '../shared/OverviewSearch.svelte';
  import OverviewToolbar from '../shared/OverviewToolbar.svelte';
  import type { CatalogEntry } from '$lib/domain/types';
  import { characterOverviewSearch } from '$lib/search/overview';
  import {
    hasCharacterFilters,
    matchesCharacterFilters,
    readCharacterFilterState,
    writeCharacterFilterState,
    type CharacterFilterState
  } from '$lib/domain/character-filters';
  import { getCharacterPreviewUrl } from '$lib/data/visual-assets';
  import { formatDocumentTitle } from '$lib/site';
  import { useTrailblazerPreference } from '$lib/client/trailblazer-preference';
  import { isVisibleStaticCharacter } from '$lib/domain/trailblazer';

  const gameLabels = useGameLabels();

  export let entries: CatalogEntry[] = [];
  export let title: string | undefined = undefined;
  export let description: string | undefined = undefined;
  const trailblazer = useTrailblazerPreference().state;

  let draftQuery = '';
  let synchronizedQuery: string | undefined;
  let clientReady = false;
  onMount(() => (clientReady = true));

  $: params = clientReady ? new URLSearchParams($page.url.searchParams) : new URLSearchParams();
  $: appliedQuery = params.get('q') ?? '';
  $: synchronizeDraft(appliedQuery);
  $: filterState = readCharacterFilterState(params);
  $: sort = params.get('sort') ?? 'rarity';
  $: visibleEntries = entries.filter(({ id }) => isVisibleStaticCharacter(id, $trailblazer.gender));
  $: heroArtwork = visibleEntries
    .slice(0, 3)
    .map((entry) => ({ id: entry.id, url: getCharacterPreviewUrl(entry.id) }))
    .filter((entry): entry is { id: string; url: string } => Boolean(entry.url));
  $: search = characterOverviewSearch(appliedQuery, $trailblazer.gender);
  $: filtered = entries
    .filter((entry) => matchesCharacterFilters(entry, filterState))
    .flatMap(search.match)
    .sort((a, b) => {
      const byIdMatch = search.compareId(a, b);
      if (byIdMatch) return byIdMatch;
      if (sort === 'name') return a.name.localeCompare(b.name, 'zh-CN');
      if (sort === 'id') return Number(a.id) - Number(b.id);
      return (b.rarity ?? 0) - (a.rarity ?? 0) || a.name.localeCompare(b.name, 'zh-CN');
    });
  const pagination = createOverviewPagination(36, (url) =>
    goto(url, { replaceState: true, noScroll: true, keepFocus: true })
  );
  $: pagination.synchronize(
    clientReady ? $page.url : undefined,
    filtered.length,
    $navigating !== null
  );
  $: ({ pageSize, pages, currentPage } = $pagination);
  $: visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const options = (key: 'path' | 'element' | 'rarity', labelKey?: 'pathName' | 'elementName') =>
    [
      ...new Map(
        entries
          .filter((entry) => entry[key] !== undefined)
          .map((entry) => [String(entry[key]), String(labelKey ? entry[labelKey] : entry[key])])
      ).entries()
    ]
      .sort((a, b) => a[1].localeCompare(b[1], 'zh-CN'))
      .map(([value, label]) => ({ value, label }));

  function synchronizeDraft(query: string) {
    if (query === synchronizedQuery) return;
    synchronizedQuery = query;
    draftQuery = query;
  }

  async function navigate(next: URLSearchParams) {
    const query = next.toString();
    await goto(
      `${trailingSlashHref($page.url.pathname)}${query ? `?${query}` : ''}${$page.url.hash}`,
      {
        noScroll: true,
        keepFocus: true
      }
    );
  }

  async function submitQuery() {
    const next = new URLSearchParams(params);
    const query = draftQuery.trim();
    if (query) next.set('q', query);
    else next.delete('q');
    next.delete('page');
    await navigate(next);
  }

  async function toggleFilter(category: keyof CharacterFilterState, value: string | undefined) {
    const nextState: CharacterFilterState = {
      paths: new Set(filterState.paths),
      elements: new Set(filterState.elements),
      rarities: new Set(filterState.rarities)
    };
    const selected = nextState[category];
    if (value === undefined) selected.clear();
    else if (selected.has(value)) selected.delete(value);
    else selected.add(value);
    await navigate(writeCharacterFilterState(params, nextState));
  }

  async function clearFilters() {
    await navigate(
      writeCharacterFilterState(params, {
        paths: new Set(),
        elements: new Set(),
        rarities: new Set()
      })
    );
  }

  async function clearSearchAndFilters() {
    await navigate(new URLSearchParams());
  }
</script>

<svelte:head>
  <title>{formatDocumentTitle(title)}</title>
  <meta name="description" content={description} />
</svelte:head>

<OverviewHero
  eyebrow={m.characters_eyebrow()}
  title={title ?? $gameLabels.terms.characters}
  description={description ??
    m.characters_description({ characters: $gameLabels.terms.characters }, { locale: getLocale() })}
  countLabel={m.characters_count(
    { count: entries.length, characters: $gameLabels.terms.characters },
    { locale: getLocale() }
  )}
  artwork={heroArtwork}
/>

<section
  class="overview-controls mb-6 grid gap-5"
  aria-label={m.characters_controls_aria(
    { characters: $gameLabels.terms.characters },
    { locale: getLocale() }
  )}
>
  <OverviewSearch
    id="character-search-input"
    bind:value={draftQuery}
    placeholder={m.characters_search_placeholder(
      { characters: $gameLabels.terms.characters },
      { locale: getLocale() }
    )}
    onSubmit={submitQuery}
  />

  <div class="overview-filters grid gap-4">
    <FilterGroup
      id="character-path"
      label={$gameLabels.terms.path}
      iconKind="path"
      options={options('path', 'pathName')}
      selected={filterState.paths}
      onToggle={(value) => toggleFilter('paths', value)}
    />
    <FilterGroup
      id="character-element"
      label={$gameLabels.terms.combatTypes}
      iconKind="element"
      options={options('element', 'elementName')}
      selected={filterState.elements}
      onToggle={(value) => toggleFilter('elements', value)}
    />
    <FilterGroup
      id="character-rarity"
      label={$gameLabels.terms.rarity}
      presentation="rarity"
      options={options('rarity')}
      selected={filterState.rarities}
      onToggle={(value) => toggleFilter('rarities', value)}
    />
  </div>

  <OverviewToolbar
    resultCount={filtered.length}
    hasFilters={hasCharacterFilters(filterState)}
    {sort}
    onClearFilters={clearFilters}
    onSortChange={(value) => {
      const next = new URLSearchParams(params);
      next.set('sort', value);
      next.delete('page');
      return navigate(next);
    }}
  />
</section>

{#if visible.length}
  <OverviewGrid variant="character" onColumnsChange={pagination.setColumns}>
    {#each visible as entry (entry.id)}
      <CharacterOverviewCard
        {entry}
        href={localizedHref(`/characters/${entry.id}`)}
        imageUrl={getCharacterPreviewUrl(entry.id)}
        density="compact"
      />
    {/each}
  </OverviewGrid>
  <OverviewPagination {currentPage} {pages} queryString={params.toString()} />
{:else}
  <section
    class="border-border bg-card text-card-foreground grid justify-items-center gap-3 rounded-lg border px-4 py-10 text-center"
  >
    <h2 class="m-0 text-xl font-semibold">{m.overview_empty_title()}</h2>
    <p class="text-muted-foreground m-0 text-sm">{m.overview_empty_description()}</p>
    <Button onclick={clearSearchAndFilters}>{m.overview_clear_filters()}</Button>
  </section>
{/if}
