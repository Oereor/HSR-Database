<script lang="ts">
  import { getUtilityIconUrl } from '$lib/data/visual-assets';
  import { MISSING_IMAGE_UTILITY_KEY } from '$lib/domain/visual-assets';

  const source = getUtilityIconUrl(MISSING_IMAGE_UTILITY_KEY);
  export let label = '';
  let className = '';
  export { className as class };
</script>

<span
  class={`image-fallback ${className}`}
  data-image-fallback
  style:background-image={source ? `url(${source})` : undefined}
  role={label ? 'img' : undefined}
  aria-label={label || undefined}
  aria-hidden={label ? undefined : true}
></span>

<style>
  .image-fallback {
    display: inline-grid;
    place-items: center;
    flex: 0 0 auto;
    font-size: var(--image-fallback-font-size, 1em);
    line-height: 1;
    min-inline-size: 1em;
    min-block-size: 1em;
    background-position: center;
    background-repeat: no-repeat;
    background-size: min(100%, 1.65em) min(100%, 1.65em);
  }
</style>
