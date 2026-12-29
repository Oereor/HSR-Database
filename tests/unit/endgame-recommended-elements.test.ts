import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { challengeSlotSources, resolveEndgameSlots } from '../../scripts/data/endgame-config.js';
import { generatedRoot, resolveDataRoot } from '../../scripts/data/paths.js';
import type { EndgameModeDataset } from '../../src/lib/domain/endgame.js';

const config = {
  ID: 11,
  EventIDList1: [101],
  EventIDList2: [],
  DamageType1: ['Thunder', 'Physical']
};
const tierce = {
  PHFMCACHFIJ: 12,
  DLCKKJFMJOB: 11,
  HFIAAGAKFMD: [103],
  LOJCIDLKPKG: ['Imaginary', 'Fire']
};
const context = { mode: 'moc', groupId: 1, configId: config.ID };
const sourceContext = {
  ...context,
  slot: 1,
  table: 'ChallengeMazeConfig',
  rowId: config.ID,
  field: 'DamageType1'
};
const fail = vi.fn((code: string) => {
  throw new Error(code);
});
const resolve = (row = config, tierceRow = tierce) =>
  resolveEndgameSlots(challengeSlotSources('moc', row, tierceRow), context, { fail });

describe('Endgame recommendation sources', () => {
  it('keeps canonical element order and obtains slot 3 from the matched Tierce row', () => {
    expect(resolve()).toEqual([
      { slot: 1, events: [101], recommendedElements: ['Lightning', 'Physical'] },
      { slot: 3, events: [103], recommendedElements: ['Imaginary', 'Fire'] }
    ]);
  });

  it('omits empty event lists and Tierce rows owned by a different encounter', () => {
    expect(resolve(config, { ...tierce, DLCKKJFMJOB: 99 })).toEqual([
      { slot: 1, events: [101], recommendedElements: ['Lightning', 'Physical'] }
    ]);
  });

  it('keeps an active slot with an explicit empty element array', () => {
    expect(resolve({ ...config, DamageType1: [] })[0]).toEqual({
      slot: 1,
      events: [101],
      recommendedElements: []
    });
  });

  it.each([
    [undefined, 'missing-recommended-elements', {}],
    [null, 'invalid-recommended-elements', {}],
    ['Fire', 'invalid-recommended-elements', {}],
    [['Fire', 'Other'], 'unknown-recommended-element', { arrayIndex: 1, value: '"Other"' }],
    [[42], 'unknown-recommended-element', { arrayIndex: 0, value: '42' }]
  ] as const)('reports invalid active-slot input %j with source context', (value, code, detail) => {
    const sources = challengeSlotSources('moc', { ...config, DamageType1: value });
    expect(() => resolveEndgameSlots(sources, context, { fail })).toThrow(code);
    expect(fail).toHaveBeenLastCalledWith(code, expect.any(String), {
      ...sourceContext,
      ...detail
    });
  });
});

type Slot = { slot: number; recommendedElements: string[] };
type Config = {
  ID: number;
  GroupID: number;
  EventIDList1?: number[];
  EventIDList2?: number[];
  DamageType1: string[];
  DamageType2: string[];
};
type Group = { GroupID: number; TierceID?: number };
type Tierce = {
  PHFMCACHFIJ: number;
  DLCKKJFMJOB: number;
  HFIAAGAKFMD?: number[];
  LOJCIDLKPKG: string[];
};
type PeakGroup = { ID: number; PreLevelIDList: number[]; BossLevelID: number };
type Peak = { ID: number; EventIDList?: number[]; DamageType: string[] };
type PeakBoss = { ID: number; HardEventIDList?: number[] };

async function rawRows<T>(name: string): Promise<T[]> {
  // These test rows use only safe numeric IDs and element codes, never TextMap hashes.
  return JSON.parse(
    await readFile(path.join(resolveDataRoot(), 'ExcelOutput', `${name}.json`), 'utf8')
  ) as T[];
}

function rawSlot(slot: number, events: number[] | undefined, types: string[]): Slot[] {
  return events?.length
    ? [
        {
          slot,
          recommendedElements: types.map((type) => (type === 'Thunder' ? 'Lightning' : type))
        }
      ]
    : [];
}

async function challengeRecommendations(prefix: string): Promise<Record<string, Slot[]>> {
  const [groups, configs, tierces] = await Promise.all([
    rawRows<Group>(`${prefix}GroupConfig`),
    rawRows<Config>(`${prefix}MazeConfig`),
    rawRows<Tierce>(`${prefix}MazeTierce`)
  ]);
  const expected: Record<string, Slot[]> = {};
  for (const group of groups) {
    const tierceRow = tierces.find((row) => row.PHFMCACHFIJ === group.TierceID);
    for (const configRow of configs.filter((row) => row.GroupID === group.GroupID)) {
      expected[`${group.GroupID}/${configRow.ID}`] = [
        ...rawSlot(1, configRow.EventIDList1, configRow.DamageType1),
        ...rawSlot(2, configRow.EventIDList2, configRow.DamageType2),
        ...(tierceRow?.DLCKKJFMJOB === configRow.ID
          ? rawSlot(3, tierceRow.HFIAAGAKFMD, tierceRow.LOJCIDLKPKG)
          : [])
      ];
    }
  }
  return expected;
}

async function arbitrationRecommendations(): Promise<Record<string, Slot[]>> {
  const [groups, configs, bosses] = await Promise.all([
    rawRows<PeakGroup>('ChallengePeakGroupConfig'),
    rawRows<Peak>('ChallengePeakConfig'),
    rawRows<PeakBoss>('ChallengePeakBossConfig')
  ]);
  const expected: Record<string, Slot[]> = {};
  for (const group of groups) {
    for (const id of group.PreLevelIDList) {
      const knight = configs.find((row) => row.ID === id)!;
      expected[`${group.ID}/${id}:preliminary`] = rawSlot(1, knight.EventIDList, knight.DamageType);
    }
    const id = group.BossLevelID;
    const normal = configs.find((row) => row.ID === id)!;
    const hard = bosses.find((row) => row.ID === id)!;
    expected[`${group.ID}/${id}:normal`] = rawSlot(1, normal.EventIDList, normal.DamageType);
    expected[`${group.ID}/${id}:hard`] = rawSlot(1, hard.HardEventIDList, normal.DamageType);
  }
  return expected;
}

it.each([
  ['moc', () => challengeRecommendations('Challenge')],
  ['pf', () => challengeRecommendations('ChallengeStory')],
  ['as', () => challengeRecommendations('ChallengeBoss')],
  ['aa', arbitrationRecommendations]
] as const)(
  'matches every %s encounter and slot to pinned rows in both locales',
  async (mode, read) => {
    const expected = await read();
    for (const locale of ['zh-CN', 'en']) {
      const dataset = JSON.parse(
        await readFile(path.join(generatedRoot, 'views', locale, 'endgame', `${mode}.json`), 'utf8')
      ) as EndgameModeDataset;
      const actual = Object.fromEntries(
        dataset.groups.flatMap((group) =>
          group.encounters.map((encounter) => [
            `${group.groupId}/${encounter.id}`,
            encounter.battles.map(({ slot, recommendedElements }) => ({
              slot,
              recommendedElements
            }))
          ])
        )
      );
      expect(actual, locale).toEqual(expected);
    }
  }
);
