import { readFile } from 'node:fs/promises';
import { describe, expect, it, vi } from 'vitest';
import {
  createEndgameObjectiveResolver,
  readKnightClearThreshold
} from '../../scripts/data/endgame-objectives.js';
import { projectChallengeObjectives } from '../../scripts/data/projection/endgame.js';
import { assertEndgameObjectives } from '../../scripts/data/validation/endgame-objectives.js';
import { createTextResolver } from '../../scripts/data/localization.js';
import { getLocaleConfig } from '../../scripts/data/locale-registry.js';
import { gameTextToPlain } from '../../src/lib/domain/game-text.js';
import {
  knightClearThresholdSource,
  type EndgameModeDataset
} from '../../src/lib/domain/endgame.js';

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

describe('AA Knight clear objectives', () => {
  const knight = { mode: 'aa', groupId: 12, configId: 1201, variant: 'preliminary' };
  const template = {
    ID: 3003,
    Type: 'ChallengeTarget',
    AbilityName: 'BattleTarget_TurnLimit_PeakBattle_6',
    ParamType: 'LessEqual',
    TargetParam: 6,
    TargetName: { Hash: wideHash }
  };
  const constants = (value: unknown) => [
    { ConstValueName: 'ChallengePeak_Boss_Turn_Limit', Value: { IntValue: 6 } },
    { ConstValueName: knightClearThresholdSource.key, Value: { IntValue: value } }
  ];
  function setup(templateRow = template) {
    return createEndgameObjectiveResolver(
      {
        ChallengeTargetConfig: [],
        ChallengeStoryTargetConfig: [],
        ChallengeBossTargetConfig: [],
        BattleTargetConfig: [
          { ...template, ID: 3001, TargetParam: 4 },
          { ...template, ID: 3002, TargetParam: 2 },
          { ...template, ID: 3000, AbilityName: 'BattleTarget_DeathCount', TargetParam: undefined },
          templateRow
        ]
      },
      vi.fn()
    );
  }

  it.each([
    ['zh-CN', '示例 #1[i] 轮', '示例 7 轮'],
    ['en', 'Example: #1[i] rounds', 'Example: 7 rounds']
  ] as const)(
    'projects the Mob constant through the official template reference in %s',
    async (locale, mockText, expectedText) => {
      const resolver = setup();
      const main = resolver.arbitration([3001, 3002, 3000], 'NormalTargetList', knight)!.main;
      const text = await createTextResolver(getLocaleConfig(locale), { [wideHash]: mockText });
      const goals = (rounds: number) =>
        projectChallengeObjectives(
          { main, clear: resolver.knightClear(constants(rounds)) },
          text,
          knight,
          []
        );
      const projected = goals(7);
      expect(projected.main.map(({ id, threshold }) => [id, threshold])).toEqual([
        [3001, 4],
        [3002, 2],
        [3000, 0]
      ]);
      expect(projected.clear).toMatchObject({
        id: 3003,
        condition: 'rounds-used',
        threshold: 7,
        thresholdSource: knightClearThresholdSource
      });
      expect(gameTextToPlain(projected.clear?.text)).toBe(expectedText);
      expect(gameTextToPlain(goals(8).clear?.text)).toBe(expectedText.replace('7', '8'));
      expect(() => assertEndgameObjectives(projected, 'aa', locale, 'preliminary')).not.toThrow();
      expect(() => assertEndgameObjectives(projected, 'aa', locale, 'boss-normal')).toThrow();
      expect(() =>
        assertEndgameObjectives({ main: projected.main }, 'aa', locale, 'preliminary')
      ).toThrow(/Knight clear/);
      const boss = resolver.arbitration([3003, 3001, 3002], 'NormalTargetList', {
        mode: 'aa',
        variant: 'boss-normal'
      });
      expect(boss?.clear).toBeUndefined();
      expect(boss?.main.map(({ id, threshold }) => [id, threshold])).toEqual([
        [3003, 6],
        [3001, 4],
        [3002, 2]
      ]);
    }
  );

  it('diagnoses missing, duplicate and invalid Mob constants without using the Boss value', () => {
    expect(() => readKnightClearThreshold(constants(6).slice(0, 1))).toThrow(
      /Mob_Turn_Limit.*found 0/
    );
    expect(() => readKnightClearThreshold([...constants(6), constants(7)[1]])).toThrow(
      /Mob_Turn_Limit.*found 2/
    );
    for (const value of [undefined, '6', 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => readKnightClearThreshold(constants(value))).toThrow(
        /Value\.IntValue.*positive safe integer/
      );
    }
    expect(() =>
      setup({ ...template, TargetName: { Hash: '' } }).knightClear(constants(6))
    ).toThrow(/BattleTargetConfig:3003\.TargetName/);
  });

  it.each([
    [undefined, /localized text is missing/],
    ['A template without a parameter', /does not use the round-limit parameter/],
    ['Invalid parameter #2[i]', /missing-param/]
  ] as const)(
    'fails projection for an unusable required template (%s)',
    async (templateText, reason) => {
      const text = await createTextResolver(
        getLocaleConfig('en'),
        templateText ? { [wideHash]: templateText } : {}
      );
      const clear = setup().knightClear(constants(6));
      const project = () => projectChallengeObjectives({ main: [], clear }, text, knight, []);
      expect(project).toThrow(/BattleTargetConfig:3003\.TargetName \(en, group=12, config=1201\)/);
      expect(project).toThrow(reason);
    }
  );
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
