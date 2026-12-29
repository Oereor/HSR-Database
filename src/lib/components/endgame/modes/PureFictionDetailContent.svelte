<script lang="ts">
  import GameText from '$lib/components/shared/GameText.svelte';
  import SectionHeading from '$lib/components/shared/SectionHeading.svelte';
  import type { PureFictionEncounterView, PureFictionGroupView } from '$lib/domain/endgame-view';
  import EndgameNodeSection from '../EndgameNodeSection.svelte';
  import ChallengeObjectivesSection from '../mechanics/ChallengeObjectivesSection.svelte';
  import PureFictionMechanicsSection from './PureFictionMechanicsSection.svelte';

  export let group: PureFictionGroupView;
  export let encounter: PureFictionEncounterView;
</script>

{#if group.fixedMechanics.length || group.cacophony}
  <div class="endgame-group-mechanics mb-8 [&>.endgame-mechanics-section:last-child]:mb-0">
    <PureFictionMechanicsSection
      fixedMechanics={group.fixedMechanics}
      cacophony={group.cacophony}
    />
  </div>
{/if}

<section class="pf-encounter-heading min-w-0" aria-labelledby="pf-encounter-title">
  <SectionHeading level={1} id="pf-encounter-title">
    <GameText text={encounter.label} />
  </SectionHeading>
</section>

{#if encounter.baseMechanic}
  <div class="pf-encounter-mechanic mb-6">
    <PureFictionMechanicsSection fixedMechanics={[encounter.baseMechanic]} />
  </div>
{/if}

{#if encounter.challengeObjectives}
  <div class="mb-6 min-[521px]:mb-8">
    <ChallengeObjectivesSection objectives={encounter.challengeObjectives} />
  </div>
{/if}

<div class="pf-node-list grid min-w-0 gap-8 min-[521px]:gap-12">
  {#each encounter.battles as battle (battle.slot)}
    <EndgameNodeSection {battle} waveLayout="stacked" enemyVariant="compact" />
  {/each}
</div>
