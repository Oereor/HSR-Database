<script lang="ts">
  import { Select as SelectPrimitive } from 'bits-ui';
  import { cn } from '$lib/utils.js';
  let {
    ref = $bindable(null),
    class: className,
    portalProps,
    sideOffset = 4,
    children,
    ...restProps
  }: SelectPrimitive.ContentProps & {
    portalProps?: Omit<SelectPrimitive.PortalProps, 'children'>;
  } = $props();
</script>

<SelectPrimitive.Portal {...portalProps}>
  <SelectPrimitive.Content
    bind:ref
    data-slot="select-content"
    {sideOffset}
    class={cn(
      'bg-popover text-popover-foreground border-border data-open:animate-in data-closed:animate-out data-open:fade-in-0 data-closed:fade-out-0 relative z-50 flex max-h-(--bits-select-content-available-height) min-w-(--bits-select-anchor-width) flex-col overflow-hidden rounded-lg border p-1 shadow-md',
      className
    )}
    {...restProps}
  >
    <SelectPrimitive.Viewport class="min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain">
      {@render children?.()}
    </SelectPrimitive.Viewport>
  </SelectPrimitive.Content>
</SelectPrimitive.Portal>
