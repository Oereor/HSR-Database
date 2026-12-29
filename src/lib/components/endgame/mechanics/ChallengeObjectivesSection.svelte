<script lang="ts">
  import type { EndgameChallengeObjectives } from '$lib/domain/endgame';
  import type { EndgameObjectiveView } from '$lib/domain/endgame-view';
  import { useGameLabels } from '$lib/i18n/game-labels';
  import MechanicSectionCard, {
    type MechanicObjectiveList,
    type MechanicSectionContent
  } from './MechanicSectionCard.svelte';

  let { objectives }: { objectives?: EndgameChallengeObjectives<EndgameObjectiveView> } = $props();
  const gameLabels = useGameLabels();
  const content = $derived.by((): MechanicSectionContent | undefined => {
    if (!objectives) return;
    const labels = $gameLabels.terms;
    const { main, clear, starward } = objectives;
    const lists: MechanicObjectiveList[] = [];
    if (starward?.clear)
      lists.push({ kind: 'clear', title: labels.clearTarget, items: [starward.clear] });
    if (starward?.stars.length)
      lists.push({ kind: 'stars', title: labels.starTarget, items: starward.stars });
    if (starward?.prismatic)
      lists.push({
        kind: 'prismatic',
        title: labels.starwardPrismaticGoal,
        items: [starward.prismatic]
      });
    if (!main.length && !clear && !lists.length) return;
    return {
      kind: 'objectives',
      ...(clear ? { clear: { kind: 'clear', title: labels.clearTarget, items: [clear] } } : {}),
      ...(main.length
        ? {
            main: {
              kind: clear ? 'stars' : 'main',
              ...(clear
                ? { title: labels.starTarget }
                : lists.length
                  ? { title: labels.regularMode }
                  : {}),
              items: main
            }
          }
        : {}),
      ...(lists.length ? { starward: { title: labels.starwardMode, lists } } : {})
    };
  });
</script>

{#if content}
  <section class="mt-6 min-w-0 min-[521px]:mt-8" data-endgame-challenge-objectives>
    <MechanicSectionCard title={$gameLabels.terms.challengeGoal} {content} />
  </section>
{/if}
