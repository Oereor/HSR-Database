<script lang="ts">
  import { goto } from '$app/navigation';
  import { MediaQuery } from 'svelte/reactivity';
  import * as Select from '$lib/components/ui/select';
  import * as Tooltip from '$lib/components/ui/tooltip';
  import { buttonVariants } from '$lib/components/ui/button';
  import { cn } from '$lib/utils.js';
  import GameText from '$lib/components/shared/GameText.svelte';
  import type { EndgameLocalNavigationModel } from '$lib/domain/endgame-navigation';
  import { gameTextToPlain } from '$lib/domain/game-text';
  import { m } from '$lib/paraglide/messages.js';

  let { navigation }: { navigation: EndgameLocalNavigationModel } = $props();
  const compact = new MediaQuery('(max-width: 1080px)', true);
  const items = $derived(navigation.sections.flatMap(({ items }) => items));
  const currentId = $derived(items.find(({ current }) => current)?.id);

  const linkClass = cn(
    buttonVariants({ variant: 'ghost' }),
    'h-auto min-h-9 w-full min-w-0 justify-start border-l-2 px-2 py-2 text-left whitespace-normal wrap-anywhere text-muted-foreground aria-[current=page]:border-l-primary aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary'
  );
  function selectEncounter(id: string) {
    const item = items.find((item) => item.id === id);
    if (item && !item.current) void goto(item.href, { keepFocus: true });
  }
</script>

<aside
  class="endgame-local-nav border-border sticky top-[var(--anchor-offset)] max-h-[calc(100dvh-var(--anchor-offset)-1rem)] min-w-0 [scrollbar-width:thin] overflow-y-auto border-r pr-4 [@media(max-width:1080px)]:hidden"
>
  <nav class="grid gap-6" aria-label={navigation.ariaLabel}>
    {#each navigation.sections as section}
      <section>
        <h2 class="text-muted-foreground m-0 mb-3 text-xs font-semibold tracking-wide">
          {section.label}
        </h2>
        <div class="grid min-w-0 gap-1">
          {#each section.items as item (item.id)}
            <Tooltip.Root disabled={!item.title}>
              <Tooltip.Trigger>
                {#snippet child({ props })}
                  <a
                    {...{ ...props, type: undefined, disabled: undefined }}
                    class={linkClass}
                    href={item.href}
                    aria-current={item.current ? 'page' : undefined}
                  >
                    <GameText text={item.label} />
                  </a>
                {/snippet}
              </Tooltip.Trigger>
              <Tooltip.Content side="right"><GameText text={item.title} /></Tooltip.Content>
            </Tooltip.Root>
          {/each}
        </div>
      </section>
    {/each}
  </nav>
</aside>

{#if compact.current}
  <div class="endgame-local-nav-mobile hidden min-w-0 [@media(max-width:1080px)]:block">
    <Select.Root type="single" value={currentId} onValueChange={selectEncounter}>
      <Select.Trigger
        class="endgame-local-nav-trigger h-auto min-h-11 w-full min-w-0 py-2 text-start"
        aria-label={m.endgame_local_current_aria({
          menu: navigation.menuLabel,
          current: gameTextToPlain(navigation.currentLabel)
        })}
      >
        <span class="min-w-0 wrap-anywhere"><GameText text={navigation.currentLabel} /></span>
      </Select.Trigger>
      <Select.Content
        align="start"
        aria-label={navigation.menuLabel}
        class="endgame-local-options w-(--bits-select-anchor-width) motion-reduce:animate-none"
      >
        {#each navigation.sections as section}
          {#if section.items.length}
            <Select.Group>
              <Select.GroupHeading class="text-muted-foreground px-2 py-1.5 text-xs font-semibold">
                {section.label}
              </Select.GroupHeading>
              {#each section.items as item (item.id)}
                <Select.Item
                  value={item.id}
                  label={gameTextToPlain(item.label)}
                  class="data-[selected]:bg-muted/50 min-h-11 cursor-pointer wrap-anywhere"
                >
                  <GameText text={item.label} />
                </Select.Item>
              {/each}
            </Select.Group>
          {/if}
        {/each}
      </Select.Content>
    </Select.Root>
  </div>
{/if}
