import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import { createEndgameObjectiveResolver } from '../../scripts/data/endgame-objectives.js';
import { projectChallengeObjectives } from '../../scripts/data/projection/endgame.js';
import { assertEndgameObjectives } from '../../scripts/data/validation/endgame-objectives.js';
import { createTextResolver } from '../../scripts/data/localization.js';
import { getLocaleConfig } from '../../scripts/data/locale-registry.js';
import { gameTextToPlain } from '../../src/lib/domain/game-text.js';
import type { EndgameModeDataset } from '../../src/lib/domain/endgame.js';

const wideHash = '12508471847671960592';
const roundRow = {
  ID: 1,
  ChallengeTargetType: 'ROUNDS_LEFT',
  ChallengeTargetParam1: 4,
  ChallengeTargetName: { Hash: wideHash }
};
const deathRow = {
  ID: 2,
  ChallengeTargetType: 'DEAD_AVATAR',
  ChallengeTargetName: { Hash: '2' }
};
const context = { mode: 'moc', groupId: 3, configId: 7 };

describe('encounter challenge objectives', () => {
  const setup = () => {
    const report = vi.fn();
    const resolver = createEndgameObjectiveResolver(
      {
        ChallengeTargetConfig: [
          roundRow,
          deathRow,
          { ...roundRow, ID: 3, ChallengeTargetParam1: undefined }
        ],
        ChallengeStoryTargetConfig: [],
        ChallengeBossTargetConfig: [],
        BattleTargetConfig: [
          { ID: 10, Type: 'PassTarget', AbilityName: 'BattleTarget_FantasticStoryBattleScore1' }
        ]
      },
      report
    );
    return { report, resolver };
  };

  it('preserves reference order, the full hash and the default zero for downed characters', async () => {
    const { resolver, report } = setup();
    const result = resolver.challenge(
      'moc',
      7,
      [2, 1],
      {
        PHFMCACHFIJ: 12,
        DLCKKJFMJOB: 7,
        OGEOMCGNNMP: [1],
        GNGENMHNLAH: 2
      },
      context
    )!;
    expect(result.main[1].textSource).toMatchObject({ ref: { hash: wideHash } });
    expect(result.main.map(({ id, condition, threshold }) => [id, condition, threshold])).toEqual([
      [2, 'downed-characters', 0],
      [1, 'rounds-left', 4]
    ]);
    const text = await createTextResolver(getLocaleConfig('en'), {
      [wideHash]: 'Fixture left <unbreak>#1[i]</unbreak>',
      '2': 'Fixture downed #1'
    });
    const projection = projectChallengeObjectives(result, text, context, []);
    expect(projection.main.map(({ text }) => gameTextToPlain(text))).toEqual([
      'Fixture downed 0',
      'Fixture left 4'
    ]);
    expect(projection.starward?.stars.map(({ id }) => id)).toEqual([1]);
    expect(projection.starward?.prismatic?.id).toBe(2);
    expect(report).not.toHaveBeenCalled();
  });

  it('omits absent lists and an unrelated Tierce row, and diagnoses invalid references and parameters', () => {
    const { resolver, report } = setup();
    expect(
      resolver.challenge(
        'moc',
        7,
        undefined,
        {
          PHFMCACHFIJ: 12,
          DLCKKJFMJOB: 8,
          OGEOMCGNNMP: [1]
        },
        context
      )
    ).toBeUndefined();
    expect(resolver.challenge('moc', 7, [], undefined, context)).toBeUndefined();
    expect(resolver.challenge('moc', 7, [99, 3], undefined, context)).toBeUndefined();
    expect(resolver.arbitration([10], 'NormalTargetList', { mode: 'aa' })).toBeUndefined();
    expect(report.mock.calls.map(([code]) => code)).toEqual([
      'unresolved-objective-reference',
      'invalid-objective-parameter',
      'invalid-aa-objective'
    ]);
  });

  it('retains semantic identity for parity and reports missing or malformed text', async () => {
    const { resolver } = setup();
    const source = resolver.challenge('moc', 7, [1, 2], undefined, context)!;
    const text = await createTextResolver(getLocaleConfig('en'), { '2': 'Missing argument #2[i]' });
    const diagnostics: Parameters<typeof projectChallengeObjectives>[3] = [];
    const projection = projectChallengeObjectives(source, text, context, diagnostics);
    expect(projection.main.map(({ id, text }) => [id, text])).toEqual([
      [1, undefined],
      [2, undefined]
    ]);
    expect(diagnostics.map(({ context }) => context.targetId)).toEqual([1, 2]);
    expect(() => assertEndgameObjectives(projection, 'moc', 'fixture')).not.toThrow();
    expect(() => assertEndgameObjectives(projection, 'aa', 'fixture')).toThrow(/invalid/i);
  });
});

it.each(['zh-CN', 'en'] as const)(
  'preserves locked target parameters and grouping in %s',
  async (locale) => {
    async function encounter(mode: string, groupId: number, encounterId: string) {
      const data = JSON.parse(
        await readFile(`src/lib/generated/views/${locale}/endgame/${mode}.json`, 'utf8')
      ) as EndgameModeDataset;
      return data.groups
        .find((group) => group.groupId === groupId)
        ?.encounters.find(({ id }) => id === encounterId)?.challengeObjectives;
    }
    for (const [mode, group, id, main, stars, prismatic, clear] of [
      ['moc', 1037, '5612', [10, 20, 0], [15, 30, 0], 33, undefined],
      ['pf', 2028, '20284', [40000, 50000, 60000], [60000, 75000, 90000], 99000, 45000],
      ['as', 3023, '30234', [4000, 5200, 6600], [6000, 7800, 9900], 10200, undefined]
    ] as const) {
      const result = await encounter(mode, group, id);
      expect(result?.main.map(({ threshold }) => threshold)).toEqual(main);
      expect(result?.starward?.stars.map(({ threshold }) => threshold)).toEqual(stars);
      expect(result?.starward?.prismatic?.threshold).toBe(prismatic);
      expect(result?.starward?.clear?.threshold).toBe(clear);
      for (const target of result?.main ?? []) {
        expect(gameTextToPlain(target.text)).toContain(String(target.threshold));
        expect(target.text).not.toMatch(/#\d/);
      }
    }
    for (const [id, thresholds] of [
      ['1201:preliminary', [4, 2, 0]],
      ['1202:preliminary', [4, 2, 0]],
      ['1203:preliminary', [4, 2, 0]],
      ['1204:normal', [6, 4, 2]],
      ['1204:hard', [2]]
    ] as const) {
      const result = await encounter('aa', 12, id);
      expect(result?.main.map(({ threshold }) => threshold)).toEqual(thresholds);
      expect(result?.main.every(({ table, text }) => table === 'BattleTargetConfig' && text)).toBe(
        true
      );
    }
  }
);
