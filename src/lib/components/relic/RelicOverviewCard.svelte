<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  import type { RelicCatalogEntry } from '$lib/domain/types';
  import EntityOverviewCard from '../shared/EntityOverviewCard.svelte';
  import GameText from '../shared/GameText.svelte';

  const gameLabels = useGameLabels();

  export let entry: RelicCatalogEntry;
  export let href: string;
  export let imageUrl: string | undefined;
</script>

<EntityOverviewCard
  {href}
  {imageUrl}
  imageAlt=""
  artworkFit="contain"
  artworkPosition="center"
  size="compact"
  mediaPresentation="icon"
>
  <svelte:fragment slot="overlay">{$gameLabels.relicCategories[entry.category]}</svelte:fragment>
  <svelte:fragment slot="title"><GameText text={entry.name} /></svelte:fragment>
</EntityOverviewCard>
