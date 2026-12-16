<script lang="ts">
  import { browser } from '$app/environment';
  import { page } from '$app/state';
  import Palette from '@lucide/svelte/icons/palette';
  import Languages from '@lucide/svelte/icons/languages';
  import UserRound from '@lucide/svelte/icons/user-round';
  import Sun from '@lucide/svelte/icons/sun';
  import Moon from '@lucide/svelte/icons/moon';
  import Monitor from '@lucide/svelte/icons/monitor';
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import { theme, setThemePreference, type ThemePreference } from '$lib/client/theme';
  import { useTrailblazerPreference } from '$lib/client/trailblazer-preference';
  import * as Popover from '$lib/components/ui/popover';
  import * as ToggleGroup from '$lib/components/ui/toggle-group';
  import * as Tooltip from '$lib/components/ui/tooltip';
  import { Separator } from '$lib/components/ui/separator';
  import * as Sidebar from '$lib/components/ui/sidebar';
  import { trailblazerNickname } from '$lib/domain/trailblazer';
  import { localeCounterpartHref } from '$lib/i18n/routing';
  import { m } from '$lib/paraglide/messages.js';
  import type { Locale } from '$lib/paraglide/runtime.js';

  let { locale }: { locale: Locale } = $props();
  const sidebar = Sidebar.useSidebar();
  const preference = useTrailblazerPreference();
  const trailblazer = preference.state;
  const genders = ['female', 'male'] as const;
  const languages = ['zh-CN', 'en'] as const;
  const appearances = $derived([
    { value: 'light', icon: Sun, label: m.settings_theme_light({}, { locale }) },
    { value: 'dark', icon: Moon, label: m.settings_theme_dark({}, { locale }) },
    { value: 'system', icon: Monitor, label: m.settings_theme_system({}, { locale }) }
  ] satisfies { value: ThemePreference; icon: typeof Sun; label: string }[]);
  const title = $derived(m.settings_title({}, { locale }));
  const appearance = $derived(m.settings_appearance({}, { locale }));
  const language = $derived(m.settings_language({}, { locale }));
  const genderLabel = $derived(m.settings_trailblazer_gender({}, { locale }));
  let open = $state(false);
  let panel = $state<HTMLElement | null>(null);

  function focusPreference(event: Event) {
    const selected = panel?.querySelector<HTMLElement>('[data-theme-option][aria-checked="true"]');
    if (!selected) return;
    event.preventDefault();
    selected.focus({ preventScroll: true });
  }
  const href = $derived(
    browser && open ? page.url.pathname + page.url.search + page.url.hash : page.url.pathname
  );

  function selectAppearance(value: string) {
    const option = appearances.find((item) => item.value === value);
    if (option) setThemePreference(option.value);
  }

  function selectGender(value: string) {
    if (value) preference.select(value);
  }
</script>

<Popover.Root bind:open>
  <Sidebar.MenuButton
    size="lg"
    tooltipContent={title}
    tooltipContentProps={{ hidden: open || sidebar.open || sidebar.isMobile }}
  >
    {#snippet child({ props })}
      <Popover.Trigger {...props} data-settings-trigger aria-label={title}>
        <SettingsIcon class="size-6!" aria-hidden="true" />
        <span class="group-data-[collapsible=icon]:hidden">{title}</span>
      </Popover.Trigger>
    {/snippet}
  </Sidebar.MenuButton>
  <Popover.Content
    bind:ref={panel}
    onOpenAutoFocus={focusPreference}
    data-settings-panel
    aria-label={title}
    side={sidebar.isMobile ? 'top' : 'right'}
    align={sidebar.isMobile ? 'start' : 'end'}
    sideOffset={8}
    collisionPadding={8}
    class="z-60 max-h-(--bits-popover-content-available-height) w-[min(20.5rem,calc(100vw-1rem))] gap-2 overflow-y-auto p-3 motion-reduce:animate-none"
  >
    <div class="setting">
      <span><Palette aria-hidden="true" />{appearance}</span>
      <ToggleGroup.Root
        type="single"
        class="segments"
        aria-label={appearance}
        bind:value={() => $theme.preference, selectAppearance}
      >
        {#each appearances as option (option.value)}
          <Tooltip.Root ignoreNonKeyboardFocus>
            <Tooltip.Trigger>
              {#snippet child({ props })}
                <ToggleGroup.Item
                  {...props}
                  value={option.value}
                  aria-label={option.label}
                  data-theme-option={option.value}
                >
                  <option.icon aria-hidden="true" />
                </ToggleGroup.Item>
              {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content
              interactOutsideBehavior="defer-otherwise-close"
              escapeKeydownBehavior="defer-otherwise-close"
              class="z-70">{option.label}</Tooltip.Content
            >
          </Tooltip.Root>
        {/each}
      </ToggleGroup.Root>
    </div>
    <Separator />
    <div class="setting">
      <span><Languages aria-hidden="true" />{language}</span>
      <nav class="segments" aria-label={language}>
        {#each languages as target (target)}
          <a
            href={localeCounterpartHref(href, target)}
            data-sveltekit-reload
            lang={target}
            hreflang={target}
            aria-current={target === locale ? 'page' : undefined}
            data-locale={target}
            onclick={(event) => {
              if (target !== locale) return;
              event.preventDefault();
              open = false;
            }}>{target === 'zh-CN' ? '简体中文' : 'English'}</a
          >
        {/each}
      </nav>
    </div>
    <Separator />
    <div class="setting">
      <span><UserRound aria-hidden="true" />{genderLabel}</span>
      <ToggleGroup.Root
        type="single"
        class="segments"
        aria-label={genderLabel}
        bind:value={() => $trailblazer.gender, selectGender}
      >
        {#each genders as gender (gender)}
          <ToggleGroup.Item value={gender} data-trailblazer-option={gender}>
            {trailblazerNickname(locale, gender)}
          </ToggleGroup.Item>
        {/each}
      </ToggleGroup.Root>
    </div>
  </Popover.Content>
</Popover.Root>

<style>
  .setting {
    display: grid;
    grid-template-columns: 1fr min(10.5rem, 57%);
    align-items: center;
    gap: 0.375rem;
  }
  .setting > span {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-weight: 500;
  }
  .setting :global(svg) {
    width: 1rem;
    height: 1rem;
  }
  .setting :global(.segments) {
    display: flex;
    width: 100%;
    height: 34px;
    padding: 2px;
    border-radius: var(--radius-control);
    background: var(--secondary);
  }
  .setting :global(.segments > :is(a, button)) {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 1 1 0;
    height: 100%;
    padding: 0;
    border-radius: var(--radius-small);
    font-size: var(--font-helper);
    color: var(--secondary-foreground);
    white-space: nowrap;
    transition: none;
  }
  .setting :global(.segments > :hover) {
    background: var(--accent);
    color: var(--foreground);
  }
  .setting :global(.segments > :is([aria-checked='true'], [aria-current='page'])) {
    background: var(--foreground);
    color: var(--background);
    font-weight: 600;
  }
  .setting :global(.segments > :focus-visible) {
    outline: 2px solid currentColor;
    outline-offset: -4px;
    box-shadow: none;
  }
  @media (max-width: 767px) {
    .setting :global(.segments) {
      height: 36px;
    }
  }
  @media (max-width: 350px) {
    .setting > span {
      font-size: var(--font-helper);
      gap: 0.25rem;
    }
  }
</style>
