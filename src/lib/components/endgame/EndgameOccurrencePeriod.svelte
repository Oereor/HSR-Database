<script lang="ts">
  import type { EndgameMode } from '$lib/domain/endgame';
  import type { EndgamePeriodMetadata } from '$lib/domain/endgame-view';
  import type { EndgameSeasonMetadata } from '$lib/domain/endgame-occurrences';
  import { groupEndgameEncounters, type LocatedEnemy } from '$lib/domain/endgame-positions';
  import { endgameEncounterHref } from '$lib/domain/endgame-navigation';
  import { localizedHref } from '$lib/i18n/routing';
  import { m } from '$lib/paraglide/messages.js';
  import type { Locale } from '$lib/paraglide/runtime.js';
  import GameText from '$lib/components/shared/GameText.svelte';
  import { Button } from '$lib/components/ui/button';
  import EndgameEnemyGrid from './EndgameEnemyGrid.svelte';
  import { endgameEnemyGridClass } from './presentation';

  export let mode: EndgameMode;
  export let period: EndgamePeriodMetadata;
  export let enemies: LocatedEnemy[];
  export let metadata: EndgameSeasonMetadata | undefined;
  export let locale: Locale;
  export let detail = false;
  $: encounters = groupEndgameEncounters(enemies, metadata);
  $: seasonPath = `/endgame/${mode}/${period.groupId}/`;
  $: seasonHeading = `${detail ? 'enemy' : 'endgame-search'}-occurrences-${mode}-${period.groupId}`;
  function positionLabels(
    { node, stage, wave }: { node?: number; stage?: number; wave?: number },
    locale: Locale
  ): string[] {
    const labels: string[] = [];
    if (node !== undefined) labels.push(m.endgame_node({ number: node }, { locale }));
    if (stage !== undefined) labels.push(m.endgame_search_phase({ number: stage }, { locale }));
    if (wave !== undefined) labels.push(m.endgame_wave({ number: wave }, { locale }));
    return labels;
  }
</script>

<section
  data-occurrence-period={detail ? period.groupId : undefined}
  aria-labelledby={seasonHeading}
  class="grid min-w-0 gap-3"
>
  <h4 class="text-foreground m-0 text-base font-semibold wrap-anywhere" id={seasonHeading}>
    <a class="hover:text-primary hover:underline" href={localizedHref(seasonPath, locale)}>
      <GameText text={period.name} />
    </a>
  </h4>
  {#each encounters as { id, positions } (id)}
    <div
      class="grid min-w-0 gap-2"
      data-endgame-search-encounter={detail ? undefined : true}
      data-occurrence-encounter={detail ? id : undefined}
    >
      <h5 class="m-0">
        <Button
          variant="link"
          class="h-auto max-w-full p-0 text-start wrap-anywhere whitespace-normal"
          href={localizedHref(`${seasonPath}${endgameEncounterHref(id)}`, locale)}
        >
          <GameText
            text={metadata?.[id]?.label ?? m.endgame_local_stage_current({ label: id }, { locale })}
          />
        </Button>
      </h5>
      <div class={detail ? endgameEnemyGridClass : 'grid min-w-0 gap-2'}>
        {#each positions as position (position.key)}
          {@const host = position.enemies[0].host}
          {@const labels = positionLabels(position, locale)}
          <div
            class="grid min-w-0 content-start gap-2"
            data-occurrence-kind={detail ? (host ? 'summoned' : 'direct') : undefined}
            data-occurrence-host={host?.monsterId}
          >
            {#if labels.length}
              <p class="text-muted-foreground m-0 text-sm">{labels.join(' · ')}</p>
            {/if}
            {#if host}
              <p class="text-muted-foreground m-0 text-sm wrap-anywhere">
                <GameText text={m.enemy_occurrences_summon({ host: host.name }, { locale })} />
              </p>
            {/if}
            <EndgameEnemyGrid
              items={position.enemies}
              linkToEnemy={!detail}
              variant={detail ? 'compact' : 'standard'}
            />
          </div>
        {/each}
      </div>
    </div>
  {/each}
</section>
