<script lang="ts">
  import type { EndgameBattleSlotView } from '$lib/domain/endgame-view';
  import { endgameBattleAnchorId } from '$lib/domain/endgame-navigation';
  import EndgameNodeHeading from './EndgameNodeHeading.svelte';
  import EndgameWaveLayout from './EndgameWaveLayout.svelte';
  import {
    buildEndgameWaveGroups,
    type EndgameEnemyCardVariant,
    type EndgameWaveLayoutPolicy
  } from './presentation';

  export let battle: EndgameBattleSlotView;
  export let waveLayout: EndgameWaveLayoutPolicy;
  export let enemyVariant: EndgameEnemyCardVariant = 'standard';

  $: groups = buildEndgameWaveGroups(battle);
</script>

<section
  class="endgame-node-section min-w-0 scroll-mt-[var(--anchor-offset)]"
  id={endgameBattleAnchorId(battle.slot)}
  data-battle-slot={battle.slot}
>
  <EndgameNodeHeading {battle} />
  <EndgameWaveLayout {groups} policy={waveLayout} {enemyVariant} />
</section>
