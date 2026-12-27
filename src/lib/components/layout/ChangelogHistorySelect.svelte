<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import * as Select from '$lib/components/ui/select';
  import { changelogIndex, formatChangelogDate } from '$lib/content/changelog';
  import type { ChangelogIndexEntry } from '$lib/content/changelog/manifest';
  import { m } from '$lib/paraglide/messages.js';
  import type { Locale } from '$lib/paraglide/runtime.js';

  let {
    selected,
    locale,
    dialogContent,
    onSelect
  }: {
    selected: ChangelogIndexEntry;
    locale: Locale;
    dialogContent: HTMLElement | null;
    onSelect: (id: string) => void;
  } = $props();

  const compact = new MediaQuery('(width < 48rem)', true);
  const label = $derived(m.changelog_history({}, { locale }));
</script>

{#if compact.current}
  <div class="changelog-picker border-border min-w-0 border-b px-4 py-3 md:hidden">
    <Select.Root type="single" value={selected.id} onValueChange={onSelect}>
      <Select.Trigger
        aria-label={`${label} · ${selected.titles[locale]}`}
        class="h-11 w-full min-w-0 text-start"
      >
        <span class="truncate">
          {formatChangelogDate(selected.date, locale)} · {selected.titles[locale]}
        </span>
      </Select.Trigger>
      {#if dialogContent}
        <Select.Content
          portalProps={{ to: dialogContent }}
          collisionBoundary={dialogContent}
          align="start"
          aria-label={label}
          class="w-(--bits-select-anchor-width) motion-reduce:animate-none"
        >
          {#each changelogIndex as entry (entry.id)}
            <Select.Item
              value={entry.id}
              label={entry.titles[locale]}
              class="data-[selected]:bg-muted/50 min-h-11 cursor-pointer wrap-anywhere"
            >
              <span class="grid min-w-0 gap-0.5">
                <span>{entry.titles[locale]}</span>
                <time class="text-muted-foreground text-xs" datetime={entry.date}>
                  {formatChangelogDate(entry.date, locale)}
                </time>
              </span>
            </Select.Item>
          {/each}
        </Select.Content>
      {/if}
    </Select.Root>
  </div>
{/if}
