import { syntheticGameLabels } from '../helpers/game-label-fixture';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { EndgameMode, EndgameModeDataset } from '../../src/lib/domain/endgame';
import {
  buildAnomalyArbitrationLocalNavigation,
  buildApocalypticShadowLocalNavigation,
  buildMocLocalNavigation,
  buildPureFictionLocalNavigation,
  endgameBattleSlotFromHash,
  endgameEncounterHref
} from '../../src/lib/domain/endgame-navigation';
import { buildGroupView, buildPeriodView } from '../../src/lib/domain/endgame-view';

const generatedRoot = path.resolve('src', 'lib', 'generated');

async function groupView(mode: EndgameMode, groupId: number) {
  const dataset = JSON.parse(
    await readFile(path.join(generatedRoot, 'views', 'zh-CN', 'endgame', `${mode}.json`), 'utf8')
  ) as EndgameModeDataset;
  const group = dataset.groups.find((candidate) => candidate.groupId === groupId)!;
  return buildGroupView(group, [buildPeriodView(group)], new Map());
}

describe('Endgame local navigation presentation', () => {
  it('keeps encounter-only URLs and parses canonical positive battle slots', () => {
    expect(endgameEncounterHref('1204:hard')).toBe('?encounter=1204%3Ahard');
    expect(endgameEncounterHref('5612', 3)).toBe('?encounter=5612#battle-3');
    expect(endgameBattleSlotFromHash('#battle-2')).toBe(2);
    for (const hash of [
      '',
      '#battle-0',
      '#battle-03',
      '#battle-2-wave-1',
      '#battle-9007199254740992'
    ])
      expect(endgameBattleSlotFromHash(hash)).toBeUndefined();
  });
  it('MoC 生成 01–12 并保留 query route', async () => {
    const view = await groupView('moc', 1034);
    if (view.mode !== 'moc') throw new Error('MoC view mode 不匹配');
    const navigation = buildMocLocalNavigation(
      view.encounters,
      '5312',
      syntheticGameLabels().endgameModes.moc,
      'zh-CN'
    );
    expect(navigation.sections[0].items.map((item) => item.label)).toEqual([
      '01',
      '02',
      '03',
      '04',
      '05',
      '06',
      '07',
      '08',
      '09',
      '10',
      '11',
      '12'
    ]);
    expect(navigation.currentLabel).toContain(navigation.sections[0].items.at(-1)!.label);
    expect(navigation.sections[0].items.at(-1)).toMatchObject({
      href: '?encounter=5312',
      current: true
    });
  });

  it('PF 与 AS 生成独立的难度 1–4 navigation', async () => {
    const pureFiction = await groupView('pf', 2025);
    const shadow = await groupView('as', 3020);
    if (pureFiction.mode !== 'pf' || shadow.mode !== 'as')
      throw new Error('Endgame view mode 不匹配');
    const pfNavigation = buildPureFictionLocalNavigation(
      pureFiction.encounters,
      '20254',
      syntheticGameLabels().endgameModes.pf,
      'zh-CN'
    );
    const asNavigation = buildApocalypticShadowLocalNavigation(
      shadow.encounters,
      '30204',
      syntheticGameLabels().endgameModes.as,
      'zh-CN'
    );
    for (const navigation of [pfNavigation, asNavigation]) {
      expect(navigation.sections[0].items.map((item) => item.id)).toHaveLength(4);
      navigation.sections[0].items.forEach((item, index) =>
        expect(item.label).toContain(String(index + 1))
      );
      expect(navigation.sections[0].items.at(-1)?.current).toBe(true);
      expect(navigation.currentLabel).toBe(navigation.sections[0].items.at(-1)?.label);
    }
  });

  it('AA 保留骑士与王棋分组以及 normal/hard ownership', async () => {
    const view = await groupView('aa', 8);
    if (view.mode !== 'aa') throw new Error('AA view mode 不匹配');
    const navigation = buildAnomalyArbitrationLocalNavigation(
      view.encounters,
      '804:hard',
      syntheticGameLabels().endgameModes.aa,
      'zh-CN'
    );
    expect(navigation.sections.every((section) => section.label.trim() !== '')).toBe(true);
    expect(navigation.sections.map((section) => section.items.length)).toEqual([3, 2]);
    expect(navigation.sections[0].items.map((item) => item.id)).toEqual(
      view.encounters.filter(({ variant }) => variant === 'preliminary').map(({ id }) => id)
    );
    expect(navigation.sections[1].items.map((item) => item.id)).toEqual(
      view.encounters.filter(({ variant }) => variant !== 'preliminary').map(({ id }) => id)
    );
    expect(navigation.sections[1].items[1]).toMatchObject({
      href: '?encounter=804%3Ahard',
      current: true
    });
    expect(navigation.currentLabel).toBe(navigation.sections[1].items[1].label);
  });
});
