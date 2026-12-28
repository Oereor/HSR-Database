<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  import { tick } from 'svelte';
  import { browser } from '$app/environment';
  import { goto } from '$app/navigation';
  import { page } from '$app/stores';
  import SearchResultWindow from '$lib/components/search/SearchResultWindow.svelte';
  import FilterGroup from '$lib/components/shared/FilterGroup.svelte';
  import {
    matchesOccurrenceMode,
    readOccurrenceModes,
    toggleOccurrenceMode,
    writeOccurrenceModes
  } from '$lib/domain/endgame-mode-filters';
  import { groupOccurrenceNodes, type OccurrenceSeason } from '$lib/domain/endgame-positions';
  import { ENDGAME_MODES, isEndgameMode } from '$lib/domain/endgame-view';
  import { m } from '$lib/paraglide/messages.js';
  import type { Locale } from '$lib/paraglide/runtime.js';
  import EndgameOccurrenceNode from './EndgameOccurrenceNode.svelte';

  const gameLabels = useGameLabels();

  export let seasons: OccurrenceSeason[];
  export let locale: Locale;
  export let detail = false;

  const batch = 10;
  let display = { selection: '', limit: batch };
  let container: HTMLDivElement;
  let pending: URL | undefined;

  $: options = ENDGAME_MODES.map((mode) => ({
    value: mode,
    label: $gameLabels.endgameModes[mode]
  }));
  $: selected = readOccurrenceModes(browser ? $page.url.searchParams : new URLSearchParams());
  $: selectionKey = [...selected].join(',');
  $: if (display.selection !== selectionKey) display = { selection: selectionKey, limit: batch };
  $: nodes = groupOccurrenceNodes(
    seasons.filter(({ mode }) => matchesOccurrenceMode(selected, mode))
  );

  async function toggle(value: string | undefined) {
    if (value !== undefined && !isEndgameMode(value)) return;
    // Compose quick clicks against the last requested URL until navigation commits.
    const current = pending ?? $page.url;
    const modes = toggleOccurrenceMode(readOccurrenceModes(current.searchParams), value);
    const next = writeOccurrenceModes(current, modes);
    if (next.href === current.href) return;
    pending = next;
    try {
      await goto(next, { noScroll: true, keepFocus: true });
    } finally {
      if (pending === next) pending = undefined;
    }
  }

  async function showMore() {
    const firstNewNode = display.limit;
    display.limit += batch;
    await tick();
    container
      ?.querySelectorAll<HTMLAnchorElement>('[data-occurrence-node] h3 a')
      [firstNewNode]?.focus();
  }
</script>

<div bind:this={container} class="grid min-w-0 gap-6" data-occurrence-results>
  <FilterGroup
    id="occurrence-mode"
    label={m.occurrence_mode_filter({}, { locale })}
    allLabel={m.filter_all({}, { locale })}
    {options}
    {selected}
    onToggle={toggle}
  />
  {#each nodes.slice(0, display.limit) as node (node.key)}
    <EndgameOccurrenceNode {node} {locale} {detail} showMode={selected.size !== 1} />
  {:else}
    <p class="text-muted-foreground text-sm" role="status" data-occurrence-empty>
      {m.occurrence_mode_empty({}, { locale })}
    </p>
  {/each}
  {#if nodes.length > batch}
    <SearchResultWindow
      shown={display.limit}
      total={nodes.length}
      summary={m.occurrence_node_window(
        { shown: Math.min(display.limit, nodes.length), total: nodes.length },
        { locale }
      )}
      onLoadMore={showMore}
    />
  {/if}
</div>
