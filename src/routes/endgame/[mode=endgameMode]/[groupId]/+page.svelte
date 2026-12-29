<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { createEndgameClock } from '$lib/client/endgame-clock';
  import { afterNavigate } from '$app/navigation';
  import GameText from '$lib/components/shared/GameText.svelte';
  import SectionHeading from '$lib/components/shared/SectionHeading.svelte';
  import EndgameLocalNav from '$lib/components/endgame/EndgameLocalNav.svelte';
  import EndgameModeNav from '$lib/components/endgame/EndgameModeNav.svelte';
  import EndgameSeasonHero from '$lib/components/endgame/EndgameSeasonHero.svelte';
  import AnomalyArbitrationDetailContent from '$lib/components/endgame/modes/AnomalyArbitrationDetailContent.svelte';
  import ApocalypticShadowDetailContent from '$lib/components/endgame/modes/ApocalypticShadowDetailContent.svelte';
  import EndgameNodeSection from '$lib/components/endgame/EndgameNodeSection.svelte';
  import MocMechanicsSection from '$lib/components/endgame/modes/MocMechanicsSection.svelte';
  import PureFictionDetailContent from '$lib/components/endgame/modes/PureFictionDetailContent.svelte';
  import ChallengeObjectivesSection from '$lib/components/endgame/mechanics/ChallengeObjectivesSection.svelte';
  import {
    buildAnomalyArbitrationLocalNavigation,
    buildApocalypticShadowLocalNavigation,
    buildMocLocalNavigation,
    buildPureFictionLocalNavigation,
    endgameBattleAnchorId,
    endgameBattleSlotFromHash,
    endgameEncounterHref
  } from '$lib/domain/endgame-navigation';
  import { refreshEndgamePeriod, type EndgameGroupView } from '$lib/domain/endgame-view';
  import { formatDocumentTitle } from '$lib/site';
  import { m } from '$lib/paraglide/messages.js';
  export let data;
  $: modeLabel = data.gameLabels.endgameModes[data.group.mode];

  const clock = createEndgameClock(() => data.group.periods);
  onMount(clock.mount);
  afterNavigate(clock.refresh);
  $: period =
    $clock === undefined ? data.group.period : refreshEndgamePeriod(data.group.period, $clock);

  function buildLocalNavigation(
    group: EndgameGroupView,
    selectedId: string,
    locale: typeof data.locale,
    label: string,
    slot: number | undefined
  ) {
    const navigation =
      group.mode === 'moc'
        ? buildMocLocalNavigation(group.encounters, selectedId, label, locale)
        : group.mode === 'pf'
          ? buildPureFictionLocalNavigation(group.encounters, selectedId, label, locale)
          : group.mode === 'as'
            ? buildApocalypticShadowLocalNavigation(group.encounters, selectedId, label, locale)
            : buildAnomalyArbitrationLocalNavigation(group.encounters, selectedId, label, locale);
    if (group.mode === 'aa' || slot === undefined) return navigation;
    const anchored = new Set(
      group.encounters
        .filter(({ battles }) => battles.some((battle) => battle.slot === slot))
        .map(({ id }) => id)
    );
    if (!anchored.has(selectedId)) return navigation;
    for (const { items } of navigation.sections)
      for (const item of items)
        if (anchored.has(item.id)) item.href = endgameEncounterHref(item.id, slot);
    return navigation;
  }

  let requestedEncounter: string | null = null;
  let requestedSlot: number | undefined;
  let mainContent: HTMLDivElement | undefined;
  let navigationSequence = 0;

  async function restoreEncounterLocation() {
    const sequence = ++navigationSequence;
    const url = new URL(window.location.href);
    const encounter = url.searchParams.get('encounter');
    const slot = endgameBattleSlotFromHash(url.hash);
    requestedEncounter = encounter;
    requestedSlot = slot;
    if (slot === undefined) return;

    // The prerendered and previously selected encounters can both contain this slot ID.
    await tick();
    // Let native and router history scroll restoration finish before targeting the new DOM.
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
    if (
      sequence !== navigationSequence ||
      url.href !== window.location.href ||
      !mainContent?.isConnected ||
      !selectedEncounter ||
      selectedEncounter.mode === 'aa' ||
      (encounter !== null && selectedEncounter.id !== encounter) ||
      !selectedEncounter.battles.some((battle) => battle.slot === slot)
    )
      return;
    mainContent.querySelector(`#${endgameBattleAnchorId(slot)}`)?.scrollIntoView();
  }

  afterNavigate(() => void restoreEncounterLocation());
  $: selectedEncounter =
    data.group.encounters.find((encounter) => encounter.id === requestedEncounter) ??
    data.group.encounters.find((encounter) => encounter.id === data.group.defaultEncounterId) ??
    data.group.encounters[0];
  $: localNavigation = selectedEncounter
    ? buildLocalNavigation(data.group, selectedEncounter.id, data.locale, modeLabel, requestedSlot)
    : undefined;
  $: judgmentQuadrant =
    data.group.mode === 'aa' &&
    selectedEncounter?.mode === 'aa' &&
    selectedEncounter.judgmentQuadrantKey === data.group.judgmentQuadrant?.key
      ? data.group.judgmentQuadrant
      : undefined;
</script>

<svelte:window on:hashchange={restoreEncounterLocation} />

<svelte:head>
  <title>{formatDocumentTitle(`${data.group.period.name} · ${modeLabel}`)}</title>
  <meta
    name="description"
    content={m.endgame_group_description({
      mode: modeLabel,
      period: data.group.period.name
    })}
  />
</svelte:head>

<EndgameModeNav activeMode={data.group.mode} />
<EndgameSeasonHero {period} />

{#if selectedEncounter && localNavigation}
  <div
    class="endgame-content-layout grid grid-cols-[136px_minmax(0,1fr)] items-start gap-6 [@media(max-width:1080px)]:grid-cols-1 [@media(max-width:1080px)]:gap-4"
  >
    <EndgameLocalNav navigation={localNavigation} />
    <div bind:this={mainContent} class="endgame-main-content @container/endgame-main min-w-0">
      {#if data.group.mode === 'aa' && selectedEncounter.mode === 'aa'}
        <AnomalyArbitrationDetailContent encounter={selectedEncounter} {judgmentQuadrant} />
      {:else if data.group.mode === 'pf' && selectedEncounter.mode === 'pf'}
        <PureFictionDetailContent group={data.group} encounter={selectedEncounter} />
      {:else if data.group.mode === 'as' && selectedEncounter.mode === 'as'}
        <ApocalypticShadowDetailContent encounter={selectedEncounter} />
      {:else if data.group.mode === 'moc' && selectedEncounter.mode === 'moc'}
        {#if data.group.mode === 'moc' && data.group.memoryTurbulence}
          <div class="endgame-group-mechanics mb-8 [&>.endgame-mechanics-section:last-child]:mb-0">
            <MocMechanicsSection mechanic={data.group.memoryTurbulence} />
          </div>
        {/if}

        <section class="moc-encounter-heading min-w-0" aria-labelledby="moc-encounter-title">
          <SectionHeading level={1} id="moc-encounter-title">
            <GameText text={selectedEncounter.label} />
          </SectionHeading>
        </section>

        {#if selectedEncounter.memoryTurbulence}
          <MocMechanicsSection mechanic={selectedEncounter.memoryTurbulence} />
        {/if}

        {#if selectedEncounter.challengeObjectives}
          <div class="mb-6 min-[521px]:mb-8">
            <ChallengeObjectivesSection objectives={selectedEncounter.challengeObjectives} />
          </div>
        {/if}

        <div class="moc-node-list grid min-w-0 gap-8 min-[521px]:gap-12">
          {#each selectedEncounter.battles as battle (battle.slot)}
            <EndgameNodeSection {battle} waveLayout="paired" enemyVariant="standard" />
          {/each}
        </div>
      {/if}
    </div>
  </div>
{:else}
  <p class="data-placeholder">{m.endgame_group_empty()}</p>
{/if}
