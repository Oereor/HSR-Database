<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { loadEnemyOccurrences } from '$lib/client/enemy-occurrences';
  import EndgameOccurrencePeriod from '$lib/components/endgame/EndgameOccurrencePeriod.svelte';
  import SearchResultWindow from '$lib/components/search/SearchResultWindow.svelte';
  import SectionHeading from '$lib/components/shared/SectionHeading.svelte';
  import { Button } from '$lib/components/ui/button';
  import { enemyOccurrenceKey, type EnemyOccurrenceShard } from '$lib/domain/enemy-occurrences';
  import type { EndgameMode } from '$lib/domain/endgame';
  import { ENDGAME_MODES } from '$lib/domain/endgame-view';
  import { getEndgameModeCopy } from '$lib/i18n/endgame';
  import { m } from '$lib/paraglide/messages.js';
  import type { Locale } from '$lib/paraglide/runtime.js';

  export let locale: Locale;
  export let templateId: string;
  export let monsterId: string;
  export let monsterIds: string[];
  export let revision: string;

  const batch = 3;
  let limits: Partial<Record<EndgameMode, number>> = {};
  let container: HTMLDivElement;
  let state: 'idle' | 'loading' | 'error' | 'ready' = 'idle';
  let shard: EnemyOccurrenceShard | undefined;
  let requestId = 0;

  // The projection already orders rows by schedule, encounter and card position.
  function groupPeriods(data: EnemyOccurrenceShard, id: string) {
    const groups = new Map<string, EnemyOccurrenceShard['variants'][string]>();
    for (const row of data.variants[id]) {
      const key = `${row.locator.mode}:${row.locator.groupId}`;
      const rows = groups.get(key) ?? [];
      rows.push(row);
      groups.set(key, rows);
    }
    const periods = Array.from(groups, ([key, rows]) => ({
      mode: rows[0].locator.mode,
      period: data.periods[key],
      metadata: data.encounters[key],
      enemies: rows.map((row) => ({ ...row, key: enemyOccurrenceKey(row) }))
    }));
    return ENDGAME_MODES.map((mode) => ({
      mode,
      seasons: periods.filter((p) => p.mode === mode)
    })).filter(({ seasons }) => seasons.length);
  }

  $: modes = shard ? groupPeriods(shard, monsterId) : [];

  async function load() {
    if (state === 'loading' || state === 'ready') return;
    const current = ++requestId;
    state = 'loading';
    try {
      const data = await loadEnemyOccurrences({ locale, templateId, revision, monsterIds });
      if (current !== requestId) return;
      shard = data;
      state = 'ready';
    } catch (error) {
      if (current !== requestId) return;
      console.error('Failed to load enemy occurrences', error);
      state = 'error';
    }
  }

  onMount(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          if (state === 'idle') void load();
        }
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(container);
    function enterByHash() {
      if (window.location.hash === '#occurrences' && state === 'idle') void load();
    }
    window.addEventListener('hashchange', enterByHash);
    enterByHash();
    return () => {
      requestId++;
      observer.disconnect();
      window.removeEventListener('hashchange', enterByHash);
    };
  });

  async function showMore(mode: EndgameMode, shown: number) {
    limits = { ...limits, [mode]: shown + batch };
    await tick();
    const links = container?.querySelectorAll<HTMLAnchorElement>(
      `[data-occurrence-mode="${mode}"] h4 a`
    );
    links?.[shown]?.focus();
  }
</script>

<div bind:this={container} class="grid min-h-12 min-w-0 gap-8" aria-busy={state === 'loading'}>
  {#if state === 'loading'}
    <p role="status" class="text-muted-foreground text-sm">
      {m.endgame_search_loading({}, { locale })}
    </p>
  {:else if state === 'error'}
    <div class="flex flex-wrap items-center gap-3">
      <p role="alert">{m.enemy_occurrences_error({}, { locale })}</p>
      <Button variant="outline" onclick={load} data-occurrence-retry
        >{m.enemy_occurrences_retry({}, { locale })}</Button
      >
    </div>
  {:else if state === 'ready'}
    {#each modes as { mode, seasons } (mode)}
      {@const limit = limits[mode] ?? batch}
      <section
        aria-labelledby={`enemy-occurrences-${mode}`}
        data-occurrence-mode={mode}
        class="grid min-w-0 gap-6"
      >
        <SectionHeading level={2} id={`enemy-occurrences-${mode}`}
          >{getEndgameModeCopy(mode, locale).label}</SectionHeading
        >
        {#each seasons.slice(0, limit) as { period, metadata, enemies } (period.groupId)}
          <EndgameOccurrencePeriod {locale} {mode} {period} {metadata} {enemies} detail />
        {/each}
        {#if seasons.length > batch}
          <SearchResultWindow
            shown={limit}
            total={seasons.length}
            summary={m.enemy_occurrences_window(
              { shown: Math.min(limit, seasons.length), total: seasons.length },
              { locale }
            )}
            onLoadMore={() => showMore(mode, limit)}
          />
        {/if}
      </section>
    {/each}
  {/if}
</div>
