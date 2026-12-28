<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  import { Button } from '$lib/components/ui/button';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime.js';
  import { trailingSlashHref } from '$lib/i18n/routing';
  import { goto } from '$app/navigation';
  import { page, navigating } from '$app/stores';
  import { onMount } from 'svelte';
  import {
    ENEMY_RANK_CATEGORIES,
    compareEnemyOverviewEntries,
    getEnemyCampOptions,
    hasEnemyOverviewFilters,
    isEnemyCatalogEntry,
    matchesEnemyOverviewFilters,
    readEnemyOverviewFilterState,
    writeEnemyOverviewFilterState,
    type EnemyOverviewFilterState
  } from '$lib/domain/enemy-overview';
  import { matchEnemy } from '$lib/search/enemies';
  import type { CatalogEntry, EnemyCatalogEntry } from '$lib/domain/types';
  import { formatDocumentTitle } from '$lib/site';
  import EnemyOverviewCard from './EnemyOverviewCard.svelte';
  import FilterGroup from '../shared/FilterGroup.svelte';
  import { createOverviewPagination } from '../shared/overview-pagination';
  import OverviewGrid from '../shared/OverviewGrid.svelte';
  import OverviewHero from '../shared/OverviewHero.svelte';
  import OverviewPagination from '../shared/OverviewPagination.svelte';
  import OverviewSearch from '../shared/OverviewSearch.svelte';
  import OverviewToolbar from '../shared/OverviewToolbar.svelte';

  const gameLabels = useGameLabels();

  export let entries: CatalogEntry[] = [];
  export let enemyPortraits: Record<string, string> = {};

  $: title = $gameLabels.terms.enemyCreatures;
  $: description = m.enemies_description({ enemyCreatures: title }, { locale: getLocale() });

  const heroEnemyIds = ['1005010', '2004010', '4034010'] as const;

  let draftQuery = '';
  let synchronizedQuery: string | undefined;
  let clientReady = false;
  onMount(() => (clientReady = true));

  $: enemies = entries.map(enemyEntry);
  $: params = clientReady ? new URLSearchParams($page.url.searchParams) : new URLSearchParams();
  $: appliedQuery = params.get('q') ?? '';
  $: synchronizeDraft(appliedQuery);
  $: filterState = readEnemyOverviewFilterState(params);
  $: sort = params.get('sort') ?? 'rarity';
  $: heroArtwork = heroEnemyIds.flatMap((id) =>
    enemyPortraits[id] ? [{ id, url: enemyPortraits[id] }] : []
  );
  $: filtered = enemies
    .filter((entry) => matchesEnemyOverviewFilters(entry, filterState))
    .flatMap((entry) => {
      const match = matchEnemy(entry, appliedQuery);
      return match ? [match] : [];
    })
    .sort(
      (a, b) =>
        Number(b.exactId) - Number(a.exactId) ||
        compareEnemyOverviewEntries(a.entry, b.entry, sort, filterState.weaknesses)
    );
  const pagination = createOverviewPagination(48, (url) =>
    goto(url, { replaceState: true, noScroll: true, keepFocus: true })
  );
  $: pagination.synchronize(
    clientReady ? $page.url : undefined,
    filtered.length,
    $navigating !== null
  );
  $: ({ pageSize, pages, currentPage } = $pagination);
  $: visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  $: campOptions = getEnemyCampOptions(enemies);
  $: weaknessOptions = [
    ...new Map(
      enemies.flatMap((entry) =>
        entry.representative.weaknesses.map(
          (weakness) => [weakness.element, weakness.name] as const
        )
      )
    ).entries()
  ]
    .sort((a, b) => a[1].localeCompare(b[1], 'zh-CN'))
    .map(([value, label]) => ({ value, label }));

  function enemyEntry(entry: CatalogEntry): EnemyCatalogEntry {
    if (!isEnemyCatalogEntry(entry)) throw new Error(`敌方单位目录 ${entry.id} 缺少必要投影`);
    return entry;
  }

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

  async function toggleFilter(category: keyof EnemyOverviewFilterState, value: string | undefined) {
    const nextState: EnemyOverviewFilterState = {
      camps: new Set(filterState.camps),
      types: new Set(filterState.types),
      weaknesses: new Set(filterState.weaknesses)
    };
    const selected = nextState[category];
    if (value === undefined) selected.clear();
    else if (selected.has(value)) selected.delete(value);
    else selected.add(value);
    await navigate(writeEnemyOverviewFilterState(params, nextState));
  }

  async function clearFilters() {
    await navigate(
      writeEnemyOverviewFilterState(params, readEnemyOverviewFilterState(new URLSearchParams()))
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
  eyebrow={m.enemies_eyebrow()}
  {title}
  {description}
  countLabel={m.enemies_count(
    { count: enemies.length, enemyCreatures: title },
    { locale: getLocale() }
  )}
  artwork={heroArtwork}
/>

<section
  class="overview-controls mb-6 grid gap-5"
  aria-label={m.enemies_controls_aria({ enemyCreatures: title }, { locale: getLocale() })}
>
  <OverviewSearch
    id="enemy-search-input"
    bind:value={draftQuery}
    placeholder={m.enemies_search_placeholder({ enemyCreatures: title }, { locale: getLocale() })}
    onSubmit={submitQuery}
  />

  <div class="overview-filters grid gap-4">
    <FilterGroup
      id="enemy-type"
      label={m.filter_enemy_type()}
      options={ENEMY_RANK_CATEGORIES.map((option) => ({
        value: option.code,
        label:
          option.code === 'normal'
            ? m.enemy_filter_normal()
            : option.code === 'elite'
              ? m.enemy_filter_elite()
              : m.enemy_filter_boss()
      }))}
      selected={filterState.types}
      onToggle={(value) => toggleFilter('types', value)}
    />
    <FilterGroup
      id="enemy-weakness"
      label={$gameLabels.terms.weaknessTypes}
      iconKind="element"
      options={weaknessOptions}
      selected={filterState.weaknesses}
      onToggle={(value) => toggleFilter('weaknesses', value)}
    />
    <FilterGroup
      id="enemy-camp"
      label={$gameLabels.terms.faction}
      allLabel={m.filter_enemy_camp_all({}, { locale: getLocale() })}
      options={campOptions}
      selected={filterState.camps}
      onToggle={(value) => toggleFilter('camps', value)}
    />
  </div>

  <OverviewToolbar
    resultCount={filtered.length}
    hasFilters={hasEnemyOverviewFilters(filterState)}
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
  <OverviewGrid onColumnsChange={pagination.setColumns}>
    {#each visible as { entry, variant } (entry.id)}
      <EnemyOverviewCard {entry} {variant} imageUrl={enemyPortraits[entry.id]} />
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
