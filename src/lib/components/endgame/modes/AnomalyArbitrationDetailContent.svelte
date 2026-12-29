<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  import type {
    AnomalyArbitrationEncounterView,
    AnomalyArbitrationJudgmentQuadrantView
  } from '$lib/domain/endgame-view';
  import EndgameNodeHeading from '../EndgameNodeHeading.svelte';
  import EndgameWaveLayout from '../EndgameWaveLayout.svelte';
  import BuffOptionGroup from '../mechanics/BuffOptionGroup.svelte';
  import ChallengeObjectivesSection from '../mechanics/ChallengeObjectivesSection.svelte';
  import MechanicSectionCard from '../mechanics/MechanicSectionCard.svelte';
  import { buildEndgameWaveGroups } from '../presentation';
  import { m } from '$lib/paraglide/messages.js';

  const gameLabels = useGameLabels();

  export let encounter: AnomalyArbitrationEncounterView;
  export let judgmentQuadrant: AnomalyArbitrationJudgmentQuadrantView | undefined = undefined;

  $: battle = encounter.battles[0];
  $: traitContent = {
    kind: 'segments' as const,
    items: encounter.traits.map((trait) => ({
      key: trait.id,
      title: trait.name,
      description: trait.description
    }))
  };
</script>

<div class="aa-detail grid min-w-0 gap-6 min-[521px]:gap-8" data-aa-stage-detail>
  {#if battle}
    <div class="[&>.section-heading-shared]:mb-0">
      <EndgameNodeHeading {battle} encounterTitle={encounter.label} />
    </div>
  {/if}

  {#if encounter.traits.length}
    <section class="aa-detail__traits" data-endgame-mechanics="chess-traits">
      <MechanicSectionCard
        title={m.endgame_chess_traits()}
        content={traitContent}
        headingLevel={2}
        tone="debuff"
      />
    </section>
  {/if}

  {#if judgmentQuadrant?.options.length}
    <section class="aa-detail__quadrant" data-endgame-mechanics="judgment-quadrant">
      <BuffOptionGroup
        title={$gameLabels.terms.arbitralQuadrant}
        options={judgmentQuadrant.options}
        headingLevel={2}
      />
    </section>
  {/if}

  <ChallengeObjectivesSection objectives={encounter.challengeObjectives} />

  <div class="aa-detail__waves grid min-w-0 gap-8 min-[521px]:gap-12" data-aa-waves>
    {#each encounter.battles as battle (battle.slot)}
      <EndgameWaveLayout
        groups={buildEndgameWaveGroups(battle)}
        policy="paired"
        enemyVariant="standard"
      />
    {/each}
  </div>
</div>
