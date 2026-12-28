<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  export let characterAccent: string | undefined = undefined;
  import GameText from '$lib/components/shared/GameText.svelte';
  import type { SkillCombatMeta } from '$lib/domain/types';
  import { getLocale } from '$lib/paraglide/runtime.js';
  import * as m from '$lib/paraglide/messages.js';

  const gameLabels = useGameLabels();

  export let meta: SkillCombatMeta;

  const formatNumber = (value: number) =>
    new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 10 }).format(value);
  const formatDelta = (value: number) => `${value > 0 ? '+' : ''}${formatNumber(value)}`;
  $: stanceLabels = {
    single: $gameLabels.terms.singleTarget,
    aoe: $gameLabels.terms.aoe,
    blast: $gameLabels.terms.blast
  } as const;
  $: stanceDisplay = (meta.stanceDisplay ?? []).filter(
    (stance) => Number.isFinite(stance.value) && stance.value > 0
  );
  $: hasStanceDisplay = stanceDisplay.length > 0;
  $: hasRows =
    !!meta.specialResource ||
    meta.battlePointDelta !== undefined ||
    meta.energyGain !== undefined ||
    hasStanceDisplay ||
    (!hasStanceDisplay && meta.toughnessDamage !== undefined);
</script>

{#if hasRows}<dl
    class="skill-combat-meta"
    style:--character-accent={characterAccent}
    aria-label={m.skill_combat_meta()}
  >
    {#if meta.specialResource}<div data-combat-meta="special-resource">
        <dt style:color={characterAccent ? 'var(--character-accent)' : undefined}>
          {$gameLabels.terms.abilityCost}
        </dt>
        <dd><GameText text={meta.specialResource} /></dd>
      </div>{/if}
    {#if meta.battlePointDelta !== undefined}<div data-combat-meta="battle-point">
        <dt style:color={characterAccent ? 'var(--character-accent)' : undefined}>
          {$gameLabels.terms.skillPoints}
        </dt>
        <dd>{formatDelta(meta.battlePointDelta)}</dd>
      </div>{/if}
    {#if meta.energyGain !== undefined}<div data-combat-meta="energy-gain">
        <dt style:color={characterAccent ? 'var(--character-accent)' : undefined}>
          {$gameLabels.terms.energyRegeneration}
        </dt>
        <dd>{formatNumber(meta.energyGain)}</dd>
      </div>{/if}
    {#if hasStanceDisplay}<div data-combat-meta="toughness-damage">
        <dt style:color={characterAccent ? 'var(--character-accent)' : undefined}>
          {$gameLabels.terms.toughnessReduction}
        </dt>
        <dd class="stance-display">
          {#each stanceDisplay as stance (stance.type)}
            <span data-stance-display={stance.type}
              >{stanceLabels[stance.type]}：{formatNumber(stance.value)}</span
            >
          {/each}
        </dd>
      </div>{:else if meta.toughnessDamage !== undefined}<div data-combat-meta="toughness-damage">
        <dt style:color={characterAccent ? 'var(--character-accent)' : undefined}>
          {$gameLabels.terms.toughnessReduction}
        </dt>
        <dd>{formatNumber(meta.toughnessDamage)}</dd>
      </div>{/if}
  </dl>{/if}
