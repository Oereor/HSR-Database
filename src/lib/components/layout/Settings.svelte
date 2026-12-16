<script lang="ts">
  import { browser } from '$app/environment';
  import { page } from '$app/state';
  import CheckIcon from '@lucide/svelte/icons/check';
  import SettingsIcon from '@lucide/svelte/icons/settings';
  import { theme, setThemePreference, type ThemePreference } from '$lib/client/theme';
  import { useTrailblazerPreference } from '$lib/client/trailblazer-preference';
  import * as Popover from '$lib/components/ui/popover';
  import * as RadioGroup from '$lib/components/ui/radio-group';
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
    { value: 'light', label: m.settings_theme_light({}, { locale }) },
    { value: 'dark', label: m.settings_theme_dark({}, { locale }) },
    { value: 'system', label: m.settings_theme_system({}, { locale }) }
  ] satisfies { value: ThemePreference; label: string }[]);
  const title = $derived(m.settings_title({}, { locale }));
  const appearance = $derived(m.settings_appearance({}, { locale }));
  const language = $derived(m.settings_language({}, { locale }));
  const genderLabel = $derived(m.settings_trailblazer_gender({}, { locale }));
  let open = $state(false);
  const href = $derived(
    browser && open ? page.url.pathname + page.url.search + page.url.hash : page.url.pathname
  );

  function selectAppearance(value: string) {
    const option = appearances.find((item) => item.value === value);
    if (option) setThemePreference(option.value);
  }
</script>

{#snippet choice(label: string, selected: boolean)}
  {#if selected}<CheckIcon class="text-primary size-3.5 shrink-0" aria-hidden="true" />{/if}
  <span class:font-semibold={selected}>{label}</span>
{/snippet}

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
    data-settings-panel
    aria-label={title}
    side={sidebar.isMobile ? 'top' : 'right'}
    align={sidebar.isMobile ? 'start' : 'end'}
    sideOffset={8}
    collisionPadding={8}
    class="z-60 max-h-(--bits-popover-content-available-height) w-[min(20rem,calc(100vw-1rem))] gap-3 overflow-y-auto p-3 motion-reduce:animate-none"
  >
    <div class="grid gap-2">
      <span class="text-muted-foreground text-xs font-medium">{appearance}</span>
      <RadioGroup.Root
        class="grid grid-cols-3 gap-1.5"
        aria-label={appearance}
        orientation="horizontal"
        value={$theme.preference}
        onValueChange={selectAppearance}
      >
        {#each appearances as option (option.value)}
          <RadioGroup.Item
            value={option.value}
            class="flex min-h-11 items-center justify-center gap-1"
            data-theme-option={option.value}
          >
            {@render choice(option.label, $theme.preference === option.value)}
          </RadioGroup.Item>
        {/each}
      </RadioGroup.Root>
    </div>
    <Separator />
    <nav class="grid gap-2" aria-label={language}>
      <span class="text-muted-foreground text-xs font-medium">{language}</span>
      <div class="grid grid-cols-2 gap-1.5">
        {#each languages as target (target)}
          <a
            href={localeCounterpartHref(href, target)}
            data-sveltekit-reload
            lang={target}
            hreflang={target}
            aria-current={target === locale ? 'page' : undefined}
            data-locale={target}
            class="selection-card aria-[current=page]:border-primary! flex min-h-11 items-center justify-center gap-1 no-underline"
            onclick={(event) => {
              if (target !== locale) return;
              event.preventDefault();
              open = false;
            }}
          >
            {@render choice(target === 'zh-CN' ? '简体中文' : 'English', target === locale)}
          </a>
        {/each}
      </div>
    </nav>
    <Separator />
    <div class="grid gap-2">
      <span class="text-muted-foreground text-xs font-medium">{genderLabel}</span>
      <RadioGroup.Root
        class="grid grid-cols-2 gap-1.5"
        aria-label={genderLabel}
        orientation="horizontal"
        value={$trailblazer.gender}
        onValueChange={preference.select}
      >
        {#each genders as gender (gender)}
          <RadioGroup.Item
            value={gender}
            class="flex min-h-11 items-center justify-center gap-1"
            data-trailblazer-option={gender}
          >
            {@render choice(trailblazerNickname(locale, gender), $trailblazer.gender === gender)}
          </RadioGroup.Item>
        {/each}
      </RadioGroup.Root>
    </div>
  </Popover.Content>
</Popover.Root>
