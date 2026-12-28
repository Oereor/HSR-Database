<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  import { Badge } from '$lib/components/ui/badge';
  import CharacterDetailIcon from '$lib/components/character/CharacterDetailIcon.svelte';
  import GameText from '$lib/components/shared/GameText.svelte';
  import type { Trace } from '$lib/domain/types';
  import * as m from '$lib/paraglide/messages.js';
  import { traceRequirementText } from './trace-requirements';

  const gameLabels = useGameLabels();

  export let trace: Trace;

  $: requirements = traceRequirementText(trace.promotionLimit, trace.characterLevelLimit);
</script>

<div class="trace-card__heading trace-card__heading--icon">
  <div class="trace-card__identity">
    <CharacterDetailIcon
      class="size-12 shrink-0"
      iconKey={trace.iconKey}
      alt=""
      fallbackClass="trace-card__icon-fallback"
    />
    <div>
      <h3><GameText text={trace.name} /></h3>
      <div class="trace-card__condition flex-wrap items-center">
        <Badge variant="outline" class="skill-effect-tag text-primary">
          {trace.type === 'stat' ? $gameLabels.terms.statBonus : $gameLabels.terms.bonusAbility}
        </Badge>
        {#if requirements}<span>{m.trace_unlock_condition()}</span>{requirements}{/if}
      </div>
    </div>
  </div>
</div>
