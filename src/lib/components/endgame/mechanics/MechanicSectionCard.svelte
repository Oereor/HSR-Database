<script lang="ts" context="module">
  import type { EndgameObjectiveView } from '$lib/domain/endgame-view';

  export interface MechanicObjectiveList {
    kind: 'main' | 'clear' | 'stars' | 'prismatic';
    title?: string;
    items: EndgameObjectiveView[];
  }

  export type MechanicSectionContent =
    | { kind: 'description'; description: string }
    | {
        kind: 'segments';
        items: Array<{ key: string | number; title: string; description: string }>;
      }
    | {
        kind: 'objectives';
        clear?: MechanicObjectiveList;
        main?: MechanicObjectiveList;
        starward?: { title: string; lists: MechanicObjectiveList[] };
      };

  export type MechanicSectionTone = 'buff' | 'debuff';
</script>

<script lang="ts">
  import Flag from '@lucide/svelte/icons/flag';
  import Star from '@lucide/svelte/icons/star';
  import * as Card from '$lib/components/ui/card';
  import GameText from '$lib/components/shared/GameText.svelte';

  export let title: string;
  export let content: MechanicSectionContent;
  export let headingLevel: 2 | 3 | 4 = 2;
  export let tone: MechanicSectionTone = 'buff';

  $: headingTag = `h${headingLevel}` as const;
  $: itemHeadingTag = `h${Math.min(headingLevel + 1, 5)}` as const;
</script>

{#snippet objectiveList(list: MechanicObjectiveList, level: number)}
  {@const ObjectiveIcon = list.kind === 'clear' ? Flag : Star}
  {#if list.title}
    <svelte:element this={`h${level}`} class="mb-2 text-sm font-semibold">
      {list.title}
    </svelte:element>
  {/if}
  <ul
    class:mechanic-section-card__segments--two={list.items.length === 2}
    class:mechanic-section-card__segments--three={list.items.length >= 3}
    class="mechanic-section-card__segments m-0 list-none p-0"
    role="list"
    data-endgame-objective-list={list.kind}
  >
    {#each list.items as item, index (`${item.key}:${index}`)}
      <li class="mechanic-section-card__segment" data-endgame-objective={item.key}>
        <p class="mechanic-section-card__objective grid grid-cols-[16px_minmax(0,1fr)] gap-x-2">
          <ObjectiveIcon size={16} class="text-muted-foreground" aria-hidden="true" />
          <GameText text={item.text} />
        </p>
      </li>
    {/each}
  </ul>
{/snippet}

<article
  class={`mechanic-section-card season-mechanic-card min-w-0 ${tone === 'debuff' ? 'mechanic-section-card--debuff' : ''}`}
  data-mechanic-tone={tone}
>
  <Card.Root
    size="sm"
    class={content.kind === 'objectives'
      ? undefined
      : 'border-l-2 border-l-[color-mix(in_srgb,var(--mechanic-accent)_72%,transparent)]'}
  >
    <Card.Header>
      <svelte:element
        this={headingTag}
        class="m-0 text-lg leading-snug font-semibold wrap-anywhere"
        class:mechanic-section-card__title={content.kind !== 'objectives'}
        class:season-mechanic-card__title={content.kind !== 'objectives'}
        class:text-foreground={content.kind === 'objectives'}
      >
        <GameText text={title} />
      </svelte:element>
    </Card.Header>
    <Card.Content>
      {#if content.kind === 'description'}
        <p><GameText text={content.description} /></p>
      {:else if content.kind === 'segments'}
        <div
          class:mechanic-section-card__segments--two={content.items.length === 2}
          class:mechanic-section-card__segments--three={content.items.length >= 3}
          class:season-mechanic-card__segments--two={content.items.length === 2}
          class:season-mechanic-card__segments--three={content.items.length >= 3}
          class="mechanic-section-card__segments season-mechanic-card__segments"
          data-mechanic-section-segments={content.items.length}
          data-season-mechanic-segments={content.items.length}
        >
          {#each content.items as item (item.key)}
            <article class="mechanic-section-card__segment season-mechanic-card__segment">
              <svelte:element this={itemHeadingTag}><GameText text={item.title} /></svelte:element>
              <p><GameText text={item.description} /></p>
            </article>
          {/each}
        </div>
      {:else}
        <div class="grid gap-4">
          {#if content.clear}
            <div>{@render objectiveList(content.clear, headingLevel + 1)}</div>
          {/if}
          {#if content.main}
            <div>{@render objectiveList(content.main, headingLevel + 1)}</div>
          {/if}
          {#if content.starward}
            <div class="grid min-w-0 gap-3">
              <svelte:element this={itemHeadingTag} class="m-0 text-base font-semibold">
                {content.starward.title}
              </svelte:element>
              {#each content.starward.lists as list (list.kind)}
                <div>{@render objectiveList(list, headingLevel + 2)}</div>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    </Card.Content>
  </Card.Root>
</article>

<style>
  .mechanic-section-card {
    --mechanic-accent: var(--primary);
    --mechanic-title-color: var(--gold-soft);

    container: mechanic / inline-size;
  }

  .mechanic-section-card--debuff {
    --mechanic-accent: var(--negative);
    --mechanic-title-color: color-mix(in srgb, var(--mechanic-accent) 78%, var(--text-primary));
  }

  .mechanic-section-card__title {
    color: var(--mechanic-title-color);
  }

  .mechanic-section-card :global(p) {
    margin: 0;
    color: var(--text-body);
    font-size: var(--font-body);
    line-height: 1.7;
    overflow-wrap: anywhere;
  }

  .mechanic-section-card__objective :global(svg.lucide) {
    margin-block-start: calc((1lh - 16px) / 2);
  }

  .mechanic-section-card__segments {
    display: grid;
    min-width: 0;
  }

  .mechanic-section-card__segment {
    min-width: 0;
  }

  .mechanic-section-card__segment + .mechanic-section-card__segment {
    margin-top: var(--space-4);
    border-top: 1px solid var(--surface-border);
    padding-top: var(--space-4);
  }

  .mechanic-section-card__segment h3,
  .mechanic-section-card__segment h4,
  .mechanic-section-card__segment h5 {
    margin: 0 0 var(--space-2);
    color: var(--text-primary);
    font-size: var(--font-meta-value);
    font-weight: 650;
    line-height: 1.4;
  }

  .mechanic-section-card--debuff {
    --game-color-override: color-mix(in srgb, var(--mechanic-accent) 84%, var(--text-primary));
  }

  @container mechanic (min-width: 600px) {
    .mechanic-section-card__segments--two,
    .mechanic-section-card__segments--three {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .mechanic-section-card__segment,
    .mechanic-section-card__segment + .mechanic-section-card__segment {
      margin-top: 0;
      border-top: 0;
      padding: 0 var(--space-4);
    }

    .mechanic-section-card__segment:first-child {
      padding-left: 0;
    }

    .mechanic-section-card__segment:nth-child(even) {
      border-left: 1px solid var(--surface-border);
      padding-right: 0;
    }

    .mechanic-section-card__segments--three .mechanic-section-card__segment:last-child {
      grid-column: 1 / -1;
      margin-top: var(--space-4);
      border-top: 1px solid var(--surface-border);
      padding: var(--space-4) 0 0;
    }
  }

  @container mechanic (min-width: 840px) {
    .mechanic-section-card__segments--three {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .mechanic-section-card__segments--three .mechanic-section-card__segment,
    .mechanic-section-card__segments--three .mechanic-section-card__segment:nth-child(even),
    .mechanic-section-card__segments--three .mechanic-section-card__segment:last-child {
      grid-column: auto;
      margin-top: 0;
      border-top: 0;
      border-left: 0;
      padding: 0 var(--space-4);
    }

    .mechanic-section-card__segments--three .mechanic-section-card__segment:first-child {
      padding-left: 0;
    }

    .mechanic-section-card__segments--three
      .mechanic-section-card__segment
      + .mechanic-section-card__segment {
      border-left: 1px solid var(--surface-border);
    }

    .mechanic-section-card__segments--three .mechanic-section-card__segment:last-child {
      padding-right: 0;
    }
  }
</style>
