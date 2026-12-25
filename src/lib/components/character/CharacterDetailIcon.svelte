<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import AssetImage from '$lib/components/shared/AssetImage.svelte';
  import MonochromeIcon from '$lib/components/shared/MonochromeIcon.svelte';
  import { getCharacterDetailIconUrl } from '$lib/data/visual-assets';
  import type { CharacterDetailIconKey } from '$lib/domain/character-detail-icons';
  import { cn } from '$lib/utils.js';

  let {
    iconKey,
    class: className,
    ...attributes
  }: Omit<ComponentProps<typeof MonochromeIcon>, 'src' | 'missing'> & {
    iconKey?: CharacterDetailIconKey;
  } = $props();

  const src = $derived(getCharacterDetailIconUrl(iconKey));
</script>

{#if iconKey?.startsWith('property--')}
  <MonochromeIcon {...attributes} {src} class={className} />
{:else}
  <!-- Skill, trace and eidolon artwork contains internal shading and occasional colour. -->
  <AssetImage
    loading="lazy"
    decoding="async"
    {...attributes}
    {src}
    class={cn(className, 'rounded-md bg-neutral-800 dark:bg-transparent')}
  />
{/if}
