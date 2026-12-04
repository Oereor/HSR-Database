<script lang="ts">
  import GameText from '$lib/components/shared/GameText.svelte';
  import SemanticIconLabel from '$lib/components/shared/SemanticIconLabel.svelte';
  import SkillEffectTag from '$lib/components/shared/SkillEffectTag.svelte';
  import SkillExtraEffects from '$lib/components/shared/SkillExtraEffects.svelte';
  import EnemySkillFactFlow from './EnemySkillFactFlow.svelte';
  import { getElementColor } from '$lib/domain/elements';
  import type { EnemySkillView } from '$lib/domain/enemy-view';

  export let skill: EnemySkillView;
</script>

<article class="enemy-skill-detail" data-enemy-skill-detail={skill.id}>
  <header class="enemy-skill-detail__heading">
    <h3><GameText text={skill.name} /></h3>
    <SkillEffectTag effect={skill.tag} />
    {#if skill.damageType}
      <SemanticIconLabel
        kind="element"
        code={skill.damageType.element}
        label={skill.damageType.name}
        color={getElementColor(skill.damageType.element)}
      />
    {/if}
  </header>
  <p class:muted={!skill.description} class="enemy-skill-detail__description">
    <GameText text={skill.description} />
  </p>
  <SkillExtraEffects effects={skill.extraEffects} />

  <EnemySkillFactFlow detail={skill.detail} />
</article>

<style>
  .enemy-skill-detail {
    min-width: 0;
    align-self: start;
    border: 1px solid var(--border);
    border-radius: var(--radius-card);
    background: var(--card);
    padding: clamp(1rem, 2vw, 1.5rem);
  }
  .enemy-skill-detail__heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
  }
  .enemy-skill-detail h3 {
    min-width: 0;
    max-width: 100%;
    margin: 0;
    font-size: var(--font-major-title);
    font-weight: 700;
    line-height: 1.35;
    overflow-wrap: anywhere;
  }
  .enemy-skill-detail__heading > :global(.semantic-icon-label) {
    min-width: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
  }
  .enemy-skill-detail__description {
    margin: 1rem 0 0;
    color: var(--text-body);
    font-size: var(--font-body);
    line-height: 1.75;
  }
  @media (max-width: 520px) {
    .enemy-skill-detail {
      padding: var(--space-4);
    }
  }
</style>
