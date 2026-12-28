<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  import type { EndgameMechanicView, PureFictionCacophonyView } from '$lib/domain/endgame-view';
  import MechanicSectionCard from '../mechanics/MechanicSectionCard.svelte';
  import PureFictionCacophonySection from './PureFictionCacophonySection.svelte';

  const gameLabels = useGameLabels();

  export let fixedMechanics: EndgameMechanicView[] = [];
  export let cacophony: PureFictionCacophonyView | undefined = undefined;

  $: battleWillContent = {
    kind: 'segments' as const,
    items: fixedMechanics.map((mechanic) => ({
      key: mechanic.id,
      title: mechanic.name,
      description: mechanic.description
    }))
  };
</script>

{#if fixedMechanics.length}
  <section
    class="endgame-mechanics-section endgame-mechanics-section--fixed mb-6 min-w-0"
    data-endgame-mechanics="battle-will"
  >
    <MechanicSectionCard
      title={$gameLabels.terms.gritMechanics}
      content={battleWillContent}
      headingLevel={2}
    />
  </section>
{/if}

{#if cacophony?.options.length}
  <PureFictionCacophonySection {cacophony} />
{/if}
