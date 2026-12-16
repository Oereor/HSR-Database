<script lang="ts">
  import MonochromeIcon from '$lib/components/shared/MonochromeIcon.svelte';
  import SemanticIconLabel from '$lib/components/shared/SemanticIconLabel.svelte';
  import AssetImage from '$lib/components/shared/AssetImage.svelte';

  let src: string | undefined = '/valid-a.svg';
  let decorative = false;
  let missing = false;
  let iconMissing = false;
</script>

<label
  >Source
  <select bind:value={src}>
    <option value="/valid-a.svg">Valid A</option>
    <option value="/valid-b.svg">Valid B</option>
    <option value="/broken.png">Broken</option>
    <option value={undefined}>Missing</option>
    <option value=" ">Whitespace</option>
  </select>
</label>
<label><input type="checkbox" bind:checked={decorative} />Decorative</label>
<div class="stage" data-missing={missing}>
  <AssetImage
    {src}
    {decorative}
    alt="Synthetic entity"
    width={120}
    height={80}
    fallbackClass="fixture-fallback"
    bind:missing
  />
</div>

<div class="icon-stage" data-missing={iconMissing}>
  <MonochromeIcon
    {src}
    {decorative}
    alt="Synthetic icon"
    style="width: 36px; height: 36px"
    bind:missing={iconMissing}
  />
</div>
<SemanticIconLabel kind="element" code="Fire" label="Element" color="rebeccapurple" />
<SemanticIconLabel kind="character" code="1001" label="Character" />

<style>
  .stage {
    width: 120px;
    height: 80px;
  }
  .stage :global(.fixture-fallback) {
    width: 120px;
    height: 80px;
  }
</style>
