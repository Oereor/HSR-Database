<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  import type { ApocalypticShadowBattleSlotView } from '$lib/domain/endgame-view';
  import { endgameBattleAnchorId } from '$lib/domain/endgame-navigation';
  import EndgameNodeHeading from '../EndgameNodeHeading.svelte';
  import BuffOptionGroup from '../mechanics/BuffOptionGroup.svelte';
  import AsBossDossier from './AsBossDossier.svelte';

  const gameLabels = useGameLabels();

  export let battle: ApocalypticShadowBattleSlotView;
</script>

<section
  class="as-node-section min-w-0 scroll-mt-[var(--anchor-offset)]"
  id={endgameBattleAnchorId(battle.slot)}
  data-as-battle-slot={battle.slot}
  data-battle-slot={battle.slot}
>
  <EndgameNodeHeading {battle} />

  <AsBossDossier stages={battle.stages} bossGuide={battle.bossGuide} />

  {#if battle.axiomSet?.options.length}
    <section
      class="as-node-section__axiom mt-6 min-w-0 min-[521px]:mt-8"
      data-endgame-mechanics="axiom"
    >
      <BuffOptionGroup
        title={$gameLabels.terms.finalityAxiom}
        options={battle.axiomSet.options}
        headingLevel={4}
        level={2}
      />
    </section>
  {/if}
</section>
