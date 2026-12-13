<script lang="ts">
  import { onMount } from 'svelte';
  import { loadEnemyOccurrences } from '$lib/client/enemy-occurrences';
  import EndgameOccurrenceResults from '$lib/components/endgame/EndgameOccurrenceResults.svelte';
  import { Button } from '$lib/components/ui/button';
  import { enemyOccurrenceKey, type EnemyOccurrenceShard } from '$lib/domain/enemy-occurrences';
  import { m } from '$lib/paraglide/messages.js';
  import type { Locale } from '$lib/paraglide/runtime.js';

  export let locale: Locale;
  export let templateId: string;
  export let monsterId: string;
  export let monsterIds: string[];
  export let revision: string;

  let container: HTMLDivElement;
  let state: 'idle' | 'loading' | 'error' | 'ready' = 'idle';
  let shard: EnemyOccurrenceShard | undefined;
  let requestId = 0;

  function groupPeriods(data: EnemyOccurrenceShard, id: string) {
    const groups = new Map<string, EnemyOccurrenceShard['variants'][string]>();
    for (const row of data.variants[id]) {
      const key = `${row.locator.mode}:${row.locator.groupId}`;
      const rows = groups.get(key) ?? [];
      rows.push(row);
      groups.set(key, rows);
    }
    return Array.from(groups, ([key, rows]) => ({
      mode: rows[0].locator.mode,
      period: data.periods[key],
      metadata: data.encounters[key],
      enemies: rows.map((row) => ({ ...row, key: enemyOccurrenceKey(row) }))
    }));
  }

  $: seasons = shard ? groupPeriods(shard, monsterId) : [];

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
    <EndgameOccurrenceResults {seasons} {locale} detail />
  {/if}
</div>
