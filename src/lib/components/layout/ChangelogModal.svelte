<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import { onMount, tick, type Component } from 'svelte';
  import * as Dialog from '$lib/components/ui/dialog';
  import { Button } from '$lib/components/ui/button';
  import { changelogIndex, formatChangelogDate, loadChangelogBody } from '$lib/content/changelog';
  import {
    acknowledgeChangelogEntries,
    nextUnreadChangelogId,
    readChangelogIds,
    saveChangelogIds
  } from '$lib/domain/changelog';
  import { m } from '$lib/paraglide/messages.js';
  import type { Locale } from '$lib/paraglide/runtime.js';

  export let locale: Locale;

  const entryIds = changelogIndex.map(({ id }) => id);
  const displayedIds = new Set<string>();
  let readIds: ReadonlySet<string> | null = null;
  let persistentStorage: Storage | undefined;
  let sessionStorage: Storage | undefined;
  let isOpen = false;
  let selectedId: string | undefined;
  let body: Component | undefined;
  let failed = false;
  let articlePane: HTMLElement;
  let returnFocus: HTMLElement | undefined;
  let requestVersion = 0;

  $: selected = changelogIndex.find(({ id }) => id === selectedId);
  $: if (isOpen && selectedId) void loadSelection(locale, selectedId);

  function getStorage(key: 'localStorage' | 'sessionStorage'): Storage | undefined {
    try {
      return window[key];
    } catch {
      return undefined;
    }
  }

  function storedReadIds(): ReadonlySet<string> | null {
    const persistent = readChangelogIds(persistentStorage);
    const session = readChangelogIds(sessionStorage);
    return persistent && session ? new Set([...persistent, ...session]) : (persistent ?? session);
  }

  onMount(() => {
    persistentStorage = getStorage('localStorage');
    sessionStorage = getStorage('sessionStorage');
    readIds = storedReadIds();
    const unread = nextUnreadChangelogId(entryIds, readIds);
    if (unread) show(unread);
  });

  afterNavigate(({ from }) => {
    if (from) close();
  });

  function show(id: string | undefined) {
    if (isOpen) return;
    const active = document.activeElement;
    returnFocus = active instanceof HTMLElement ? active : undefined;
    selectedId = id;
    isOpen = true;
  }

  export function open() {
    show(entryIds[0]);
  }

  function close() {
    if (!isOpen) return;
    if (displayedIds.size) {
      const stored = storedReadIds();
      const known = stored && readIds ? new Set([...stored, ...readIds]) : (stored ?? readIds);
      readIds = acknowledgeChangelogEntries(entryIds, known, displayedIds);
      if (readIds && !saveChangelogIds(persistentStorage, readIds))
        saveChangelogIds(sessionStorage, readIds);
      displayedIds.clear();
    }
    requestVersion++;
    isOpen = false;
  }

  async function loadSelection(requestedLocale: Locale, id: string) {
    const version = ++requestVersion;
    body = undefined;
    failed = false;
    const current = () =>
      isOpen && requestVersion === version && locale === requestedLocale && selectedId === id;
    if (articlePane) articlePane.scrollTop = 0;
    try {
      const component = await loadChangelogBody(requestedLocale, id);
      if (!current()) return;
      body = component;
      await tick();
      if (current()) displayedIds.add(id);
    } catch {
      if (current()) failed = true;
    }
  }
</script>

<Dialog.Root
  open={isOpen}
  onOpenChange={(open) => {
    if (!open) close();
  }}
>
  <Dialog.Content
    aria-describedby={undefined}
    class={`changelog-dialog max-w-4xl ${changelogIndex.length ? 'changelog-dialog--browser' : ''}`}
    onCloseAutoFocus={(event) => {
      if (returnFocus?.isConnected) {
        event.preventDefault();
        returnFocus.focus({ preventScroll: true });
      }
      returnFocus = undefined;
    }}
  >
    <Dialog.Header>
      <Dialog.Title id="changelog-dialog-title">{m.changelog_title({}, { locale })}</Dialog.Title>
      <Dialog.Close
        label={m.changelog_close_aria({}, { locale })}
        class="changelog-dialog__close"
      />
    </Dialog.Header>

    {#if selected}
      <div class="changelog-browser">
        <nav
          class="changelog-history border-border bg-card"
          aria-label={m.changelog_history({}, { locale })}
        >
          <ul class="grid gap-1">
            {#each changelogIndex as entry (entry.id)}
              <li class="min-w-0">
                <Button
                  class="h-auto w-full min-w-0 flex-col items-start gap-1 px-3 py-2 text-start whitespace-normal"
                  variant={entry.id === selectedId ? 'secondary' : 'ghost'}
                  aria-current={entry.id === selectedId ? 'true' : undefined}
                  data-changelog-id={entry.id}
                  onclick={() => (selectedId = entry.id)}
                >
                  <span class="max-w-full wrap-anywhere">{entry.titles[locale]}</span>
                  <time class="text-muted-foreground text-xs" datetime={entry.date}>
                    {formatChangelogDate(entry.date, locale)}
                  </time>
                </Button>
              </li>
            {/each}
          </ul>
        </nav>
        <div class="changelog-picker border-border">
          <select
            class="border-input bg-background text-foreground focus-visible:ring-ring/50 h-9 w-full min-w-0 truncate rounded-md border px-2 text-sm outline-none focus-visible:ring-3"
            aria-label={m.changelog_history({}, { locale })}
            value={selectedId}
            onchange={(event) => (selectedId = event.currentTarget.value)}
          >
            {#each changelogIndex as entry (entry.id)}
              <option value={entry.id}>
                {formatChangelogDate(entry.date, locale)} · {entry.titles[locale]}
              </option>
            {/each}
          </select>
        </div>
        <div class="changelog-article-pane" bind:this={articlePane}>
          <article
            class="changelog-entry"
            data-changelog-id={selected.id}
            aria-labelledby="changelog-entry-title"
            aria-busy={!body && !failed}
          >
            <header class="border-border mb-5 space-y-2 border-b pb-4">
              <h3
                id="changelog-entry-title"
                class="text-xl font-semibold wrap-anywhere sm:text-2xl"
              >
                {selected.titles[locale]}
              </h3>
              <time class="text-muted-foreground text-sm" datetime={selected.date}>
                {formatChangelogDate(selected.date, locale)}
              </time>
            </header>
            {#if body}
              <div class="markdown-prose">
                <svelte:component this={body} />
              </div>
            {:else if failed}
              <div class="space-y-3">
                <p class="text-muted-foreground text-sm" role="status">
                  {m.changelog_load_failed({}, { locale })}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onclick={() => {
                    if (selectedId) void loadSelection(locale, selectedId);
                  }}
                >
                  {m.changelog_retry({}, { locale })}
                </Button>
              </div>
            {:else}
              <p class="text-muted-foreground text-sm" role="status">
                {m.changelog_loading({}, { locale })}
              </p>
            {/if}
          </article>
        </div>
      </div>
    {:else}
      <Dialog.Body>
        <p class="text-muted-foreground">{m.changelog_empty({}, { locale })}</p>
      </Dialog.Body>
    {/if}
  </Dialog.Content>
</Dialog.Root>

<style>
  :global(.changelog-dialog--browser) {
    height: min(44rem, 85dvh);
  }

  .changelog-browser {
    display: grid;
    min-height: 0;
    flex: 1;
    grid-template-rows: auto minmax(0, 1fr);
  }

  .changelog-history {
    display: none;
  }

  .changelog-picker {
    min-width: 0;
    border-bottom-width: 1px;
    padding: var(--space-3) var(--space-4);
  }

  .changelog-article-pane {
    min-width: 0;
    overflow: auto;
    overscroll-behavior: contain;
    padding: var(--space-4);
  }

  @media (width >= 48rem) {
    .changelog-browser {
      grid-template-rows: minmax(0, 1fr);
      grid-template-columns: minmax(12rem, 15.5rem) minmax(0, 1fr);
    }
    .changelog-history {
      display: block;
      min-width: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      border-inline-end-width: 1px;
      padding: var(--space-3);
    }
    .changelog-picker {
      display: none;
    }
    .changelog-article-pane {
      padding: var(--space-6);
    }
  }
</style>
