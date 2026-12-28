<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  import type { PureFictionCacophonyView } from '$lib/domain/endgame-view';
  import BuffOptionGroup from '../mechanics/BuffOptionGroup.svelte';

  const gameLabels = useGameLabels();

  export let cacophony: PureFictionCacophonyView;
</script>

<section
  class="endgame-mechanics-section pf-cacophony mb-6 min-w-0"
  data-endgame-mechanics="cacophony"
>
  <BuffOptionGroup
    title={$gameLabels.terms.cacophony}
    options={cacophony.options}
    headingLevel={2}
  />
</section>
