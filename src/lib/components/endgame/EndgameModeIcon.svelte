<script lang="ts">
  import MonochromeIcon from '$lib/components/shared/MonochromeIcon.svelte';
  import { getEndgameModeIconUrl } from '$lib/data/visual-assets';
  import type { EndgameMode } from '$lib/domain/endgame';
  import { ENDGAME_MODE_META } from '$lib/domain/endgame-view';

  export let mode: EndgameMode;

  $: metadata = ENDGAME_MODE_META[mode];
  $: iconUrl = getEndgameModeIconUrl(metadata.iconKey);
</script>

<MonochromeIcon
  src={iconUrl}
  decorative
  class="endgame-mode-icon pointer-events-none size-[1em] shrink-0"
  style={`color: ${metadata.accent}`}
/>
