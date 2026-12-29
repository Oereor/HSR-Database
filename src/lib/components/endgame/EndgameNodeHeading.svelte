<script lang="ts">
  import GameText from '$lib/components/shared/GameText.svelte';
  import SectionHeading from '$lib/components/shared/SectionHeading.svelte';
  import SemanticIconLabel from '$lib/components/shared/SemanticIconLabel.svelte';
  import { getElementColor } from '$lib/domain/elements';
  import type { EndgameBattleSlotView } from '$lib/domain/endgame-view';
  import { useGameLabels } from '$lib/i18n/game-labels';
  import { m } from '$lib/paraglide/messages.js';

  export let battle: EndgameBattleSlotView;
  export let encounterTitle: string | undefined = undefined;

  const gameLabels = useGameLabels();
  let headingLevel: 2 | 3;
  $: headingLevel = encounterTitle === undefined ? 3 : 2;
</script>

{#snippet title()}
  {#if encounterTitle === undefined}
    {m.endgame_node({ number: battle.slot })}
  {:else}
    <GameText text={encounterTitle} />
  {/if}
{/snippet}

{#if battle.recommendedElements.length}
  <SectionHeading level={2} {headingLevel} inlineMeta>
    {@render title()}
    <span
      slot="meta"
      class="flex flex-wrap items-center gap-x-3 gap-y-2"
      data-endgame-recommended-elements
    >
      <span>{$gameLabels.terms.recommendedTypes}</span>
      <span class="endgame-recommended-element-list min-w-0">
        {#each battle.recommendedElements as element}
          <SemanticIconLabel
            kind="element"
            code={element}
            label={$gameLabels.elements[element]}
            color={getElementColor(element)}
          />
        {/each}
      </span>
    </span>
  </SectionHeading>
{:else}
  <SectionHeading level={2} {headingLevel}>{@render title()}</SectionHeading>
{/if}
