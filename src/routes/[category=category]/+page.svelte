<script lang="ts">
  import CharacterCatalogPage from '$lib/components/character/CharacterCatalogPage.svelte';
  import EnemyCatalogPage from '$lib/components/enemy/EnemyCatalogPage.svelte';
  import LightConeCatalogPage from '$lib/components/light-cone/LightConeCatalogPage.svelte';
  import RelicCatalogPage from '$lib/components/relic/RelicCatalogPage.svelte';
  export let data;
</script>

{#if data.category === 'characters'}
  <CharacterCatalogPage entries={data.entries} />
{:else if data.category === 'light-cones'}
  <LightConeCatalogPage entries={data.entries} />
{:else if data.category === 'enemies'}
  <EnemyCatalogPage entries={data.entries} enemyPortraits={data.enemyPortraits} />
{:else}
  <RelicCatalogPage entries={data.entries} />
{/if}
