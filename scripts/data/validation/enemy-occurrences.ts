import { isDeepStrictEqual } from 'node:util';
import {
  getEndgameEncounterMetadata,
  getEndgamePeriodPresentation
} from '../../../src/lib/i18n/endgame.js';
import { buildPeriodMetadata } from '../../../src/lib/domain/endgame-view.js';
import type { EndgameDatasetByMode, EndgameGroup } from '../../../src/lib/domain/endgame.js';
import {
  enemyOccurrenceKey,
  type EnemyOccurrenceShard
} from '../../../src/lib/domain/enemy-occurrences.js';
import type { Enemy } from '../../../src/lib/domain/types.js';
import { getLocaleProjectionPolicy } from '../projection/policy.js';
import { buildEnemyOccurrenceShards } from '../enemy-occurrences.js';
import type { Locale } from '../locale-registry.js';

// Reopen the saved cards and resolve every referenced position from the localized inputs.
// This catches missing hosts and stale values even when the shard is internally consistent.
export function validateEnemyOccurrenceProjection(
  locale: Locale,
  datasets: EndgameDatasetByMode,
  enemies: Enemy[],
  actual: Record<string, EnemyOccurrenceShard>
) {
  const expected = buildEnemyOccurrenceShards({
    locale,
    datasets,
    enemies,
    presentation: getLocaleProjectionPolicy(locale).endgameView
  });
  for (const id of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    const source = expected[id],
      saved = actual[id];
    if (
      !source ||
      !saved ||
      !isDeepStrictEqual(source.periods, saved.periods) ||
      !isDeepStrictEqual(source.encounters, saved.encounters)
    )
      throw new Error(`Enemy occurrence shard or metadata mismatch: ${locale}:${id}`);
    for (const variant of new Set([
      ...Object.keys(source.variants),
      ...Object.keys(saved.variants)
    ])) {
      const rows = source.variants[variant],
        found = saved.variants[variant];
      if (!rows || !found || rows.length !== found.length)
        throw new Error(`Enemy occurrence coverage mismatch: ${locale}:${id}:${variant}`);
      rows.forEach((row, i) => {
        if (!isDeepStrictEqual(row, found[i]))
          throw new Error(
            `Enemy occurrence data mismatch: ${locale}:${id}:${variant} ${enemyOccurrenceKey(row)}`
          );
      });
    }
  }
}

export function assertEnemyOccurrenceParity(
  left: Record<string, EnemyOccurrenceShard>,
  right: Record<string, EnemyOccurrenceShard>
) {
  for (const id of new Set([...Object.keys(left), ...Object.keys(right)])) {
    const neutral = (shard: EnemyOccurrenceShard) =>
      Object.entries(shard.variants).map(([variant, rows]) => [
        variant,
        rows.map((row) => {
          const card = row.occurrence;
          return [
            row.kind,
            row.locator,
            row.order,
            row.level,
            row.kind === 'summoned'
              ? [row.host.monsterTemplateId, row.host.monsterId, row.targetOrder]
              : null,
            card.monsterTemplateId,
            card.monsterId,
            card.count,
            card.voracityLevel,
            card.hp,
            card.speed,
            card.toughness,
            card.weaknesses.map((w) => w.element)
          ];
        })
      ]);
    if (!left[id] || !right[id] || !isDeepStrictEqual(neutral(left[id]), neutral(right[id])))
      throw new Error(`Cross-locale enemy occurrence mismatch: ${id}`);
  }
}

// A Site Messages change can affect the cached labels without changing either upstream.
// Compare the actual localized strings rather than invalidating game data for unrelated copy.
export function occurrenceLabelCheck() {
  const labels = new Map<
    string,
    { period: string; encounters: ReturnType<typeof getEndgameEncounterMetadata> }
  >();
  const shards: EnemyOccurrenceShard[] = [];
  return {
    onArtifact(logicalPath: string, value: unknown) {
      const dataset = logicalPath.match(/^views\/(zh-CN|en)\/endgame\/\w+\.json$/);
      if (dataset) {
        const locale = dataset[1] as Locale;
        for (const group of (value as { groups: EndgameGroup[] }).groups)
          labels.set(`${locale}:${group.mode}:${group.groupId}`, {
            period: buildPeriodMetadata(group, getEndgamePeriodPresentation(locale)).name,
            encounters: getEndgameEncounterMetadata(group, locale)
          });
      } else if (logicalPath.includes('/enemy-occurrences/'))
        shards.push(value as EnemyOccurrenceShard);
    },
    matches() {
      return shards.every((shard) =>
        Object.entries(shard.periods).every(([key, period]) => {
          const expected = labels.get(`${shard.locale}:${key}`);
          return (
            expected?.period === period.name &&
            Object.entries(shard.encounters[key]).every(
              ([id, meta]) => expected?.encounters[id]?.label === meta.label
            )
          );
        })
      );
    }
  };
}
