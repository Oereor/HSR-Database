<script lang="ts">
  import { useGameLabels } from '$lib/i18n/game-labels';
  import StatList from '$lib/components/shared/StatList.svelte';
  import StatRow from '$lib/components/shared/StatRow.svelte';
  import { getEnemyStatsAtLevel } from '$lib/domain/enemy-view';
  import type { EnemyStatCompactValue, EnemyStatProgressionCompact } from '$lib/domain/types';
  import { formatRatioPercentage, formatRoundedDecimal } from '$lib/domain/endgame-view';
  import * as m from '$lib/paraglide/messages.js';

  const gameLabels = useGameLabels();

  export let progression: EnemyStatProgressionCompact;
  export let level: number;

  $: row = getEnemyStatsAtLevel(progression, level);

  const integer = (value: EnemyStatCompactValue): string =>
    value === null ? '-' : formatRoundedDecimal(value);
  const percent = (value: EnemyStatCompactValue): string =>
    value === null ? '-' : formatRatioPercentage(value);

  $: stats = row
    ? [
        ['hp', $gameLabels?.properties.MaxHP ?? m.common_hp(), integer(row.hp)],
        ['attack', $gameLabels?.properties.Attack ?? m.common_attack(), integer(row.attack)],
        ['defence', $gameLabels?.properties.Defence ?? m.common_defence(), integer(row.defence)],
        ['speed', $gameLabels?.properties.Speed ?? m.common_speed(), integer(row.speed)],
        ['toughness', m.enemy_toughness(), integer(row.toughness)],
        [
          'effect-hit',
          $gameLabels?.properties.StatusProbability ?? m.enemy_effect_hit(),
          percent(row.effectHit)
        ],
        [
          'effect-resistance',
          $gameLabels?.properties.StatusResistance ?? m.enemy_effect_resistance(),
          percent(row.effectResistance)
        ]
      ]
    : [];
</script>

<StatList ariaLabel={m.enemy_actual_stats_aria({ level })}>
  {#each stats as stat (stat[0])}
    <StatRow data-enemy-stat={stat[0]} label={stat[1]} value={stat[2]} />
  {/each}
</StatList>
