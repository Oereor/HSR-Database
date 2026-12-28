<script lang="ts">
  import { getLocale } from '$lib/paraglide/runtime.js';
  import { useGameLabels } from '$lib/i18n/game-labels';
  import MonochromeIcon from '$lib/components/shared/MonochromeIcon.svelte';
  import * as Sidebar from '$lib/components/ui/sidebar';
  import { m } from '$lib/paraglide/messages.js';
  import { getNavigationIconUrl } from '$lib/data/visual-assets';
  import { isNavigationItemActive, localizedNavigationItems } from '$lib/navigation';
  export let pathname: string;
  export let onSelect: (() => void) | undefined = undefined;
  const gameLabels = useGameLabels();
  $: navigationItems = localizedNavigationItems(getLocale(), $gameLabels.terms);
</script>

<nav class="primary-navigation" aria-label={m.navigation_primary_aria()}>
  <Sidebar.Menu>
    {#each navigationItems as item}
      {@const active = isNavigationItemActive(pathname, item)}
      <Sidebar.MenuItem>
        <Sidebar.MenuButton
          size="lg"
          isActive={active}
          tooltipContent={item.label}
          class="data-active:border-primary/35 data-active:bg-sidebar-accent border border-transparent"
        >
          {#snippet child({ props })}
            <a
              {...props}
              href={item.href}
              aria-label={item.label}
              aria-current={active ? 'page' : undefined}
              onclick={() => onSelect?.()}
            >
              <span
                class="primary-navigation__icon size-6 shrink-0 [&_.navigation-image-fallback]:size-full"
                aria-hidden="true"
                ><MonochromeIcon
                  class="size-full"
                  src={getNavigationIconUrl(item.iconKey)}
                  alt=""
                  fallbackClass="navigation-image-fallback"
                /></span
              >
              <span class="group-data-[collapsible=icon]:hidden">{item.label}</span>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
    {/each}
  </Sidebar.Menu>
</nav>
