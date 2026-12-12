import {
  buildOccurrenceView,
  buildPeriodMetadata,
  buildSummonCard,
  detailOccurrenceIdentity,
  resolveEndgameEnemyReference,
  type EndgameEnemyDetailSource,
  type EndgameViewPresentation,
  type EndgameEnemyCardView,
  type EndgamePeriodMetadata
} from '../../src/lib/domain/endgame-view.js';
import {
  collectEndgameOccurrences,
  endgameOccurrenceLocatorKey,
  type EndgameSeasonMetadata
} from '../../src/lib/domain/endgame-occurrences.js';
import {
  assertEnemyOccurrenceShard,
  compareEnemyOccurrences,
  ENEMY_OCCURRENCE_SCHEMA_VERSION,
  type EnemyOccurrenceRow,
  type EnemyOccurrenceShard
} from '../../src/lib/domain/enemy-occurrences.js';
import { getEndgameEncounterMetadata } from '../../src/lib/i18n/endgame.js';
import type { Locale } from './locale-registry.js';
import type { EndgameDatasetByMode, EnemyOccurrence } from '../../src/lib/domain/endgame.js';

/** Refuse to collapse incompatible summoner contexts even if the displayed stats are equal. */
function projectionIdentity(enemy: EnemyOccurrence) {
  const identity = detailOccurrenceIdentity(enemy);
  return enemy.summonTargets?.length
    ? JSON.stringify([identity, enemy.summonTargets.map((target) => target.context)])
    : identity;
}

function cardForDetail(card: EndgameEnemyCardView) {
  // The structural row key distinguishes instances. Avoid publishing the internal
  // calculation fingerprint and self-link on an already selected variant.
  card.identity = `${card.monsterTemplateId}:${card.monsterId}`;
  delete card.enemyHref;
  return card;
}

export function buildEnemyOccurrenceShards({
  locale,
  datasets,
  enemies,
  presentation
}: {
  locale: Locale;
  datasets: EndgameDatasetByMode;
  enemies: readonly (EndgameEnemyDetailSource & { template: { monsterTemplateId: string } })[];
  presentation: EndgameViewPresentation;
}): Record<string, EnemyOccurrenceShard> {
  const catalog = new Map(enemies.map((e) => [e.template.monsterTemplateId, e]));
  const shards: Record<string, EnemyOccurrenceShard> = {};
  const periods: Record<string, EndgamePeriodMetadata> = {};
  const encounters: Record<string, EndgameSeasonMetadata> = {};

  for (const { group, stage, count, occurrence, reference } of collectEndgameOccurrences(
    datasets,
    projectionIdentity
  )) {
    const { locator } = reference;
    const season = `${locator.mode}:${locator.groupId}`;
    periods[season] ??= buildPeriodMetadata(group, presentation);
    encounters[season] ??= getEndgameEncounterMetadata(group, locale);

    function resolve({
      monsterId,
      monsterTemplateId
    }: Pick<EnemyOccurrence, 'monsterId' | 'monsterTemplateId'>) {
      const enemy = catalog.get(String(monsterTemplateId));
      if (!enemy || !enemy.monsters.some((m) => m.monsterId === String(monsterId)))
        throw new Error(
          `Missing enemy variant: ${locale}:${monsterTemplateId}:${monsterId} at ${endgameOccurrenceLocatorKey(locator)}`
        );
      return resolveEndgameEnemyReference(enemy, monsterId);
    }

    function add(row: EnemyOccurrenceRow) {
      const templateId = String(row.occurrence.monsterTemplateId);
      const shard: EnemyOccurrenceShard = (shards[templateId] ??= {
        schemaVersion: ENEMY_OCCURRENCE_SCHEMA_VERSION,
        locale,
        templateId,
        periods: {},
        encounters: {},
        variants: {}
      });
      shard.periods[season] = periods[season];
      const labels = (shard.encounters[season] ??= {});
      labels[locator.encounterId] = encounters[season][locator.encounterId];
      (shard.variants[row.occurrence.monsterId] ??= []).push(row);
    }

    const owner = cardForDetail(
      buildOccurrenceView(occurrence, resolve(occurrence), count, presentation)
    );
    add({ ...reference, kind: 'direct', level: stage.level, occurrence: owner });
    occurrence.summonTargets?.forEach((target, targetOrder) => {
      const { level, enemy } = buildSummonCard(target, resolve(target), presentation);
      add({
        ...reference,
        kind: 'summoned',
        level,
        occurrence: cardForDetail(enemy),
        host: {
          monsterId: owner.monsterId,
          monsterTemplateId: owner.monsterTemplateId,
          name: owner.name
        },
        targetOrder
      });
    });
  }
  for (const shard of Object.values(shards)) {
    for (const rows of Object.values(shard.variants))
      rows.sort((a, b) => compareEnemyOccurrences(a, b, shard.periods));
    assertEnemyOccurrenceShard(shard, locale, shard.templateId, Object.keys(shard.variants));
  }
  return shards;
}
