<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import type { OccurrenceNodeGroup } from '$lib/domain/endgame-positions';
  import { endgameEncounterHref } from '$lib/domain/endgame-navigation';
  import { localizedHref } from '$lib/i18n/routing';
  import { m } from '$lib/paraglide/messages.js';
  import type { Locale } from '$lib/paraglide/runtime.js';
  import GameText from '$lib/components/shared/GameText.svelte';
  import EndgameEnemyGrid from './EndgameEnemyGrid.svelte';

  const gameLabels = useGameLabels();

  export let node: OccurrenceNodeGroup;
  export let locale: Locale;
  export let detail = false;
  export let showMode: boolean;

  $: href = localizedHref(
    `/endgame/${node.mode}/${node.period.groupId}/${endgameEncounterHref(node.encounterId, node.anchorSlot)}`,
    locale
  );
  $: segments = [
    { kind: 'mode', text: showMode ? $gameLabels.endgameModes[node.mode] : undefined },
    { kind: 'period', text: node.period.name },
    { kind: 'encounter', text: node.encounterLabel },
    {
      kind: 'node',
      text: node.node === undefined ? undefined : m.endgame_node({ number: node.node }, { locale })
    }
  ].filter((segment) => segment.text);
</script>

<div
  class="grid min-w-0 gap-3"
  data-occurrence-node={node.key}
  data-occurrence-mode={node.mode}
  data-occurrence-encounter={node.encounterId}
>
  <h3 class="m-0 min-w-0 text-base font-semibold">
    <a
      {href}
      class="text-foreground hover:text-primary focus-visible:outline-ring inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      {#each segments as segment, index}
        <span
          data-occurrence-segment={segment.kind}
          class="inline-flex max-w-full min-w-0 items-center gap-1.5 wrap-anywhere"
        >
          {#if index}
            <ChevronRight class="text-muted-foreground size-3.5 shrink-0" aria-hidden="true" />
          {/if}
          <GameText text={segment.text} />
        </span>
      {/each}
    </a>
  </h3>
  {#each node.positions as position (position.key)}
    {@const labels = [
      position.stage === undefined
        ? undefined
        : m.endgame_search_phase({ number: position.stage }, { locale }),
      position.wave === undefined
        ? undefined
        : m.endgame_wave({ number: position.wave }, { locale })
    ].filter(Boolean)}
    <div
      class="grid min-w-0 content-start gap-2"
      data-occurrence-position={position.key}
      data-occurrence-stage={position.stage}
      data-occurrence-wave={position.wave}
    >
      {#if labels.length}
        <p class="text-muted-foreground m-0 text-sm">{labels.join(' · ')}</p>
      {/if}
      {#if position.directCards.length}
        <div data-occurrence-kind="direct" class="min-w-0">
          <EndgameEnemyGrid
            items={position.directCards}
            linkToEnemy={!detail}
            variant={detail ? 'compact' : 'standard'}
          />
        </div>
      {/if}
      {#each position.summonedGroups as { host, cards } (host.monsterId)}
        <div
          data-occurrence-kind="summoned"
          data-occurrence-host={host.monsterId}
          class="grid min-w-0 gap-2"
        >
          <p class="text-muted-foreground m-0 text-sm wrap-anywhere">
            <GameText text={m.enemy_occurrences_summon({ host: host.name }, { locale })} />
          </p>
          <EndgameEnemyGrid
            items={cards}
            linkToEnemy={!detail}
            variant={detail ? 'compact' : 'standard'}
          />
        </div>
      {/each}
    </div>
  {/each}
</div>
