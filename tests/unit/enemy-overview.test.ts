import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  compareEnemyOverviewEntries,
  getEnemyCampOptions,
  getEnemyRankCategory,
  getEnemyRankLabel,
  getWeaknessMatchCount,
  hasEnemyOverviewFilters,
  matchesEnemyOverviewFilters,
  normalizeEnemyRankFilter,
  readEnemyOverviewFilterState,
  writeEnemyOverviewFilterState
} from '../../src/lib/domain/enemy-overview';
import type { DataManifest, Enemy, EnemyCatalogEntry } from '../../src/lib/domain/types';
import { getEnemyCardImageMap } from '../../src/lib/server/enemy-assets';

const generatedRoot = path.join(process.cwd(), 'src', 'lib', 'generated');
const camp = { id: '99', sortId: 99, name: 'Fixture camp' };

describe('Enemy Overview presentation', () => {
  it('uses the localized view as the authoritative Enemy output', () => {
    expect(existsSync(path.join(generatedRoot, 'catalogs', 'enemies.json'))).toBe(false);
    expect(existsSync(path.join(generatedRoot, 'details', 'enemies'))).toBe(false);
    expect(existsSync(path.join(generatedRoot, 'views', 'zh-CN', 'catalogs', 'enemies.json'))).toBe(
      true
    );
  });

  it('将五种 raw Rank 稳定映射为三类语义', () => {
    expect(['Minion', 'MinionLv2'].map(getEnemyRankCategory)).toEqual(['normal', 'normal']);
    expect(getEnemyRankCategory('Elite')).toBe('elite');
    const bossLabels = ['LittleBoss', 'BigBoss'].map(getEnemyRankLabel);
    expect(bossLabels[0]).not.toBe('');
    expect(bossLabels[1]).toBe(bossLabels[0]);
    expect(normalizeEnemyRankFilter('MinionLv2')).toBe('normal');
    expect(normalizeEnemyRankFilter('elite')).toBe('elite');
  });

  it('每个目录弱点都来自对应 Template 的 defaultMonster', async () => {
    const catalog = JSON.parse(
      await readFile(path.join(generatedRoot, 'views', 'zh-CN', 'catalogs', 'enemies.json'), 'utf8')
    ) as EnemyCatalogEntry[];
    const manifest = JSON.parse(
      await readFile(path.join(generatedRoot, 'manifest.json'), 'utf8')
    ) as DataManifest;
    expect(catalog).toHaveLength(manifest.locales['zh-CN'].counts.enemies);
    expect(new Set(catalog.map(({ id }) => id)).size).toBe(catalog.length);
    for (const entry of catalog) {
      const detail = JSON.parse(
        await readFile(
          path.join(generatedRoot, 'views', 'zh-CN', 'details', 'enemies', `${entry.id}.json`),
          'utf8'
        )
      ) as Enemy;
      const representative = detail.monsters.find(
        ({ monsterId }) => monsterId === detail.defaultMonsterId
      )!;
      expect(entry.camp, entry.id).toEqual(detail.template.camp);
      expect(entry.representative, entry.id).toEqual({
        monsterId: representative.monsterId,
        weaknesses: representative.weaknesses
      });
    }
  }, 15_000);

  it('读取多值筛选并将旧 Rank 参数归一化为三类', () => {
    const state = readEnemyOverviewFilterState(
      new URLSearchParams(
        'type=MinionLv2&type=Elite&weakness=Ice&weakness=Imaginary&camp=99&camp=1'
      )
    );
    expect([...state.types]).toEqual(['normal', 'elite']);
    expect([...state.camps]).toEqual(['99', '1']);
    expect([...state.weaknesses]).toEqual(['Ice', 'Imaginary']);
    expect(hasEnemyOverviewFilters(state)).toBe(true);
  });

  it('类型同类 OR、弱点任意交集命中、跨类 AND', () => {
    const enemy: EnemyCatalogEntry = {
      id: '1',
      name: '测试敌方单位',
      type: 'Elite',
      camp,
      variants: [],
      representative: {
        monsterId: '1',
        weaknesses: [
          { element: 'Physical', name: '物理' },
          { element: 'Ice', name: '冰' }
        ]
      }
    };
    expect(
      matchesEnemyOverviewFilters(enemy, {
        camps: new Set(['1', '99']),
        types: new Set(['normal', 'elite']),
        weaknesses: new Set(['Ice', 'Imaginary'])
      })
    ).toBe(true);
    expect(
      matchesEnemyOverviewFilters(enemy, {
        camps: new Set(['99']),
        types: new Set(['boss']),
        weaknesses: new Set(['Ice'])
      })
    ).toBe(false);
    expect(
      matchesEnemyOverviewFilters(enemy, {
        camps: new Set(['99']),
        types: new Set(['elite']),
        weaknesses: new Set(['Imaginary'])
      })
    ).toBe(false);
    expect(
      matchesEnemyOverviewFilters(
        enemy,
        readEnemyOverviewFilterState(new URLSearchParams('type=elite&weakness=Ice&camp=1'))
      )
    ).toBe(false);
    expect(
      matchesEnemyOverviewFilters(enemy, readEnemyOverviewFilterState(new URLSearchParams()))
    ).toBe(true);
  });

  it('弱点匹配数量作为 primary，普通排序作为 secondary', () => {
    const enemy = (
      id: string,
      name: string,
      weaknesses: Array<{ element: string; name: string }>
    ): EnemyCatalogEntry => ({
      id,
      name,
      type: 'Elite',
      camp,
      variants: [],
      representative: { monsterId: id, weaknesses }
    });
    const selected = new Set(['Physical', 'Ice', 'Imaginary']);
    const entries = [
      enemy('4', '丁', [{ element: 'Fire', name: '火' }]),
      enemy('3', '丙', [{ element: 'Ice', name: '冰' }]),
      enemy('2', '乙', [
        { element: 'Physical', name: '物理' },
        { element: 'Ice', name: '冰' }
      ]),
      enemy('1', '甲', [
        { element: 'Physical', name: '物理' },
        { element: 'Ice', name: '冰' },
        { element: 'Imaginary', name: '虚数' }
      ])
    ];
    expect(entries.map((entry) => getWeaknessMatchCount(entry, selected))).toEqual([0, 1, 2, 3]);
    expect(
      entries
        .filter((entry) => getWeaknessMatchCount(entry, selected) > 0)
        .sort((a, b) => compareEnemyOverviewEntries(a, b, 'id', selected))
        .map((entry) => entry.id)
    ).toEqual(['1', '2', '3']);

    const tied = [
      enemy('20', '同名', [{ element: 'Ice', name: '冰' }]),
      enemy('10', '同名', [{ element: 'Physical', name: '物理' }])
    ];
    expect(tied.sort((a, b) => compareEnemyOverviewEntries(a, b, 'name', selected))[0].id).toBe(
      '10'
    );
  });

  it('弱点未启用时完全沿用普通排序', () => {
    const entries: EnemyCatalogEntry[] = [
      {
        id: '2',
        name: '乙',
        type: 'Elite',
        camp,
        variants: [],
        representative: { monsterId: '2', weaknesses: [{ element: 'Ice', name: '冰' }] }
      },
      {
        id: '1',
        name: '甲',
        type: 'Elite',
        camp,
        variants: [],
        representative: { monsterId: '1', weaknesses: [{ element: 'Physical', name: '物理' }] }
      }
    ];
    expect(
      entries
        .slice()
        .sort((a, b) => compareEnemyOverviewEntries(a, b, 'id', new Set()))
        .map((entry) => entry.id)
    ).toEqual(['1', '2']);
    expect(
      entries
        .slice()
        .sort((a, b) => compareEnemyOverviewEntries(a, b, 'name', new Set()))
        .map((entry) => entry.name)
    ).toEqual(['甲', '乙']);
  });

  it('deduplicates camps by ID and orders by SortID and then numeric ID', () => {
    const entries = [
      camp,
      { id: '10', sortId: 2, name: 'Same label' },
      { id: '31', sortId: 1, name: 'New camp' },
      { id: '2', sortId: 2, name: 'Same label' },
      camp
    ].map((camp, index): EnemyCatalogEntry => ({
      id: String(index + 1),
      type: 'Minion',
      name: 'Enemy',
      camp,
      variants: [],
      representative: { monsterId: String(index + 1), weaknesses: [] }
    }));
    expect(getEnemyCampOptions(entries)).toEqual([
      { value: '31', label: 'New camp' },
      { value: '2', label: 'Same label' },
      { value: '10', label: 'Same label' },
      { value: '99', label: camp.name }
    ]);
  });

  it('序列化筛选保留 query/sort 并清除 page', () => {
    const next = writeEnemyOverviewFilterState(
      new URLSearchParams('q=冰锋&sort=id&page=2&camp=4'),
      {
        camps: new Set(['99', '1']),
        types: new Set(['elite', 'boss']),
        weaknesses: new Set(['Ice', 'Imaginary'])
      }
    );
    expect(next.getAll('type')).toEqual(['elite', 'boss']);
    expect(next.getAll('camp')).toEqual(['99', '1']);
    expect(next.getAll('weakness')).toEqual(['Ice', 'Imaginary']);
    expect(next.get('q')).toBe('冰锋');
    expect(next.get('sort')).toBe('id');
    expect(next.has('page')).toBe(false);
    const reset = writeEnemyOverviewFilterState(
      next,
      readEnemyOverviewFilterState(new URLSearchParams())
    );
    expect([...reset.keys()]).toEqual(['q', 'sort']);
    expect(hasEnemyOverviewFilters(readEnemyOverviewFilterState(reset))).toBe(false);
  });

  it('真实目录包含 3/2/1/0 个匹配弱点的验证样本', async () => {
    const catalog = JSON.parse(
      await readFile(path.join(generatedRoot, 'views', 'zh-CN', 'catalogs', 'enemies.json'), 'utf8')
    ) as EnemyCatalogEntry[];
    const selected = new Set(['Physical', 'Ice', 'Imaginary']);
    const expected = new Map([
      ['4064010', 3],
      ['8034010', 2],
      ['4034010', 1],
      ['8003040', 0]
    ]);
    for (const [id, count] of expected) {
      const entry = catalog.find((item) => item.id === id);
      expect(entry, id).toBeDefined();
      expect(getWeaknessMatchCount(entry!, selected), id).toBe(count);
    }
  });

  it('Overview 只取得本地 Enemy URL，已知缺图 Template 保持 undefined', async () => {
    const portraits = await getEnemyCardImageMap();
    expect(portraits.get(1002015)).toMatch(
      /^\/generated-assets\/enemies\/icons\/Monster_\d+\.webp$/
    );
    expect(portraits.get(2002020)).toBeUndefined();
  });
});
