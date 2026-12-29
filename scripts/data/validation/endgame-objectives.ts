import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import {
  challengeObjectiveTables,
  knightClearTemplateId,
  knightClearThresholdSource,
  type EndgameDatasetByMode,
  type EndgameMode
} from '../../../src/lib/domain/endgame.js';
import { gameTextToPlain } from '../../../src/lib/domain/game-text.js';
import { readKnightClearThreshold, type PeakCommonConstantRow } from '../endgame-objectives.js';
import type { Locale } from '../locale-registry.js';
import { readTable } from '../raw.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function assertEndgameObjectives(
  value: unknown,
  mode: EndgameMode,
  location: string,
  variant?: unknown
) {
  const knight = mode === 'aa' && variant === 'preliminary';
  if (value === undefined && !knight) return;
  const invalid = () => {
    throw new Error(`Invalid Endgame challenge objectives at ${location}`);
  };
  const table = mode === 'aa' ? 'BattleTargetConfig' : challengeObjectiveTables[mode];
  const conditions =
    mode === 'aa'
      ? ['rounds-used', 'downed-characters']
      : mode === 'moc'
        ? ['rounds-left', 'downed-characters']
        : ['score'];

  function target(row: unknown, expectedTable = table, expectedConditions = conditions) {
    if (
      !isRecord(row) ||
      row.table !== expectedTable ||
      !Number.isSafeInteger(row.id) ||
      Number(row.id) <= 0 ||
      !Number.isSafeInteger(row.threshold) ||
      Number(row.threshold) < 0 ||
      typeof row.condition !== 'string' ||
      !expectedConditions.includes(row.condition) ||
      'textSource' in row ||
      (row.text !== undefined &&
        (typeof row.text !== 'string' ||
          !gameTextToPlain(row.text).trim() ||
          /#\d+/.test(row.text)))
    )
      invalid();
  }
  if (!isRecord(value) || !Array.isArray(value.main)) return invalid();
  value.main.forEach((row) => target(row));
  if (knight) {
    const clear = value.clear;
    if (
      !isRecord(clear) ||
      clear.id !== knightClearTemplateId ||
      typeof clear.threshold !== 'number' ||
      clear.threshold <= 0 ||
      typeof clear.text !== 'string' ||
      !isDeepStrictEqual(clear.thresholdSource, knightClearThresholdSource)
    )
      throw new Error(`Invalid or missing Knight clear objective at ${location}`);
    target(clear, 'BattleTargetConfig', ['rounds-used']);
  } else if (value.clear !== undefined) {
    invalid();
  }
  const starward = value.starward;
  if (starward === undefined) {
    if (!value.main.length) invalid();
    return;
  }
  if (mode === 'aa' || !isRecord(starward) || !Array.isArray(starward.stars)) return invalid();
  if (!starward.stars.length && starward.prismatic === undefined && starward.clear === undefined)
    invalid();
  starward.stars.forEach((row) => target(row));
  if (starward.prismatic !== undefined) target(starward.prismatic);
  if (starward.clear !== undefined) {
    if (mode !== 'pf') invalid();
    target(starward.clear, 'BattleTargetConfig', ['score']);
  }
}

export async function validateKnightChallengeObjectives(
  rawRoot: string,
  datasets: Record<Locale, EndgameDatasetByMode['aa']>
) {
  const [groups, levels, constants, targets] = await Promise.all([
    readTable<{ ID: number; PreLevelIDList?: number[] }>(rawRoot, 'ChallengePeakGroupConfig'),
    readTable<{ ID: number; NormalTargetList?: number[] }>(rawRoot, 'ChallengePeakConfig'),
    readTable<PeakCommonConstantRow>(rawRoot, knightClearThresholdSource.table),
    readTable<{ ID: number; TargetParam?: number; AbilityName?: string }>(
      rawRoot,
      'BattleTargetConfig'
    )
  ]);
  const expectedGroups = new Map(
    groups.map(({ ID, PreLevelIDList }) => [ID, PreLevelIDList ?? []])
  );
  const targetsByLevel = new Map(levels.map(({ ID, NormalTargetList }) => [ID, NormalTargetList]));
  const targetThresholds = new Map(
    targets.map(({ ID, TargetParam, AbilityName }) => [
      ID,
      TargetParam ?? (AbilityName === 'BattleTarget_DeathCount' ? 0 : undefined)
    ])
  );
  const clearThreshold = readKnightClearThreshold(constants);

  for (const [locale, dataset] of Object.entries(datasets)) {
    assert.equal(dataset.groups.length, expectedGroups.size, `[${locale}] AA group coverage`);
    for (const group of dataset.groups) {
      const location = `[${locale}] AA group ${group.groupId}`;
      const knights = group.encounters.filter(({ variant }) => variant === 'preliminary');
      assert.deepEqual(
        knights.map(({ configId }) => configId),
        expectedGroups.get(group.groupId),
        `${location} must match PreLevelIDList`
      );
      for (const { configId, challengeObjectives } of knights) {
        const at = `${location} Knight ${configId}`;
        const starIds = targetsByLevel.get(configId) ?? [];
        assert.deepEqual(
          challengeObjectives?.main.map(({ id, threshold }) => [id, threshold]),
          starIds.map((id) => [id, targetThresholds.get(id)]),
          `${at} must match NormalTargetList`
        );
        assert.equal(
          challengeObjectives?.clear?.threshold,
          clearThreshold,
          `${at} must use ${knightClearThresholdSource.key}`
        );
      }
    }
  }
}
