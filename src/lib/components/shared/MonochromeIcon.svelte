<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import AssetImage from './AssetImage.svelte';

  let {
    src,
    class: className,
    style,
    missing = $bindable(false),
    ...attributes
  }: Omit<ComponentProps<typeof AssetImage>, 'frame' | 'srcset'> = $props();
</script>

<!-- The native image supplies alt text, sizing and load errors. Only its successful
     branch is masked, so failed requests leave a readable, unmasked fallback. -->
<AssetImage {...attributes} {src} crossorigin="anonymous" bind:missing>
  {#snippet frame(image)}
    <span
      data-monochrome-icon
      class={className}
      {style}
      style:--icon-source={`url(${JSON.stringify(src)})`}
    >
      {@render image()}
    </span>
  {/snippet}
</AssetImage>

<style>
  [data-monochrome-icon] {
    display: inline-block;
    background-color: currentColor;
    -webkit-mask: var(--icon-source) center / contain no-repeat;
    mask: var(--icon-source) center / contain no-repeat;
    mask-mode: alpha;
  }
  [data-monochrome-icon] > :global(img) {
    display: block;
    width: 100%;
    height: 100%;
    opacity: 0;
  }
</style>
