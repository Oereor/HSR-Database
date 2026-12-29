import { matchEnemy } from '../../src/lib/search/enemies';
import { CHARACTER_NAMING_POLICY_VERSION } from '../../src/lib/search/name-metadata';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  endgameOccurrenceLocatorKey,
  type EndgameOccurrenceLocator,
  type EndgameOccurrenceOrder,
  type EndgameOccurrenceShard,
  type GlobalSearchIndex
} from '../../src/lib/domain/search-index';
import { ENDGAME_MODES } from '../../src/lib/domain/endgame-view';
import type { SearchDocument } from '../../src/lib/search/documents';
import { normalizeSearchDocument } from '../../src/lib/search/documents';
import { createFlexSearchAdapter } from '../../src/lib/search/flexsearch-adapter';
import { normalizeSearch, normalizeSearchLabel } from '../../src/lib/search/normalization';
import {
  createEndgameOccurrenceSearch,
  createGlobalSearchService,
  type GlobalSearchCatalogs
} from '../../src/lib/search/search';
import { createEndgameSearchExpander, matchEndgamePeriods } from '../../src/lib/search/endgame';
import { overviewSearch } from '../../src/lib/search/overview';
import {
  groupOccurrenceNodes,
  type OccurrenceSeason
} from '../../src/lib/domain/endgame-positions';
import { bestSearchEvidence, searchRankClass } from '../../src/lib/search/ranking';
import type { EndgameEncounter, EndgameMode } from '../../src/lib/domain/endgame';
import { getEndgameSearchEncounterLabel } from '../../src/lib/i18n/endgame';
import { m } from '../../src/lib/paraglide/messages.js';

const generated = path.resolve('src/lib/generated/views/zh-CN/catalogs');
const index = JSON.parse(
  readFileSync('static/generated/zh-CN/search.json', 'utf8')
) as GlobalSearchIndex;
const catalogs: GlobalSearchCatalogs = {
  characters: JSON.parse(readFileSync(path.join(generated, 'characters.json'), 'utf8')),
  lightCones: JSON.parse(readFileSync(path.join(generated, 'light-cones.json'), 'utf8')),
  relics: JSON.parse(readFileSync(path.join(generated, 'relics.json'), 'utf8')),
  enemies: JSON.parse(readFileSync(path.join(generated, 'enemies.json'), 'utf8'))
};
const emptyCatalogs = (): GlobalSearchCatalogs => ({
  characters: [],
  lightCones: [],
  relics: [],
  enemies: []
});
const document = (
  id: string,
  canonicalName: string,
  officialAliases: string[] = [],
  playerAliases: string[] = []
): SearchDocument => ({
  key: `character:${id}`,
  target: { kind: 'character', id },
  canonicalName,
  officialAliases,
  playerAliases
});
const bundle = (documents: SearchDocument[]): GlobalSearchIndex => ({
  schemaVersion: 3,
  normalizationVersion: 1,
  namingPolicyVersion: CHARACTER_NAMING_POLICY_VERSION,
  sourceCommit: 'fixture',
  metadataDigest: 'fixture',
  documents,
  locale: 'zh-CN',
  endgameTargets: []
});
const oracle = (docs: SearchDocument[], query: string) =>
  new Set(
    docs
      .filter(
        (doc) =>
          !!normalizeSearch(query) &&
          [doc.canonicalName, ...doc.officialAliases, ...doc.playerAliases].some((label) =>
            normalizeSearchLabel(label).includes(normalizeSearch(query))
          )
      )
      .map(({ key }) => key)
  );
const occurrence = (name: string) => ({
  identity: name,
  monsterId: 1,
  monsterTemplateId: 2,
  name,
  weaknesses: [],
  hp: { roundedPerBar: '1' },
  speed: { rounded: '1' },
  toughness: { roundedPerBar: '1' }
});
const locator = (overrides: Partial<EndgameOccurrenceLocator> = {}): EndgameOccurrenceLocator => ({
  mode: 'moc',
  groupId: 1,
  encounterId: '1',
  battleSlot: 1,
  stageId: 10,
  wave: { kind: 'fixed', number: 1 },
  monsterId: 1,
  ...overrides
});
const reference = (
  value: EndgameOccurrenceLocator,
  order: Partial<EndgameOccurrenceOrder> = {}
) => ({
  locator: value,
  order: { encounter: 0, battle: 0, stage: 0, wave: 0, card: 0, ...order }
});

it.each([
  { mode: 'moc', waves: [2, 1], stage: 1, wave: 0, otherSlot: true, labels: [2, undefined, 3] },
  { mode: 'pf', waves: [3], stage: 0, wave: 1, otherSlot: true, labels: [2, undefined, 2] },
  { mode: 'as', waves: [1], stage: 0, wave: 0, otherSlot: true, labels: [2, undefined, undefined] },
  { mode: 'as', waves: [2, 2], stage: 1, wave: 1, otherSlot: true, labels: [2, 2, 2] },
  {
    mode: 'aa',
    waves: [1],
    stage: 0,
    wave: 0,
    otherSlot: false,
    labels: [undefined, undefined, undefined]
  },
  { mode: 'aa', waves: [3], stage: 0, wave: 1, otherSlot: false, labels: [undefined, undefined, 2] }
] as const)(
  'derives $mode positioning labels from the whole encounter for a single match (%#)',
  ({ mode, waves, stage, wave, otherSlot, labels }) => {
    const enemy = {
      ...reference(locator({ mode, battleSlot: 2 }), { stage, wave }),
      key: 'only-match',
      occurrence: occurrence('Only match')
    };
    const [node] = groupOccurrenceNodes([
      {
        mode,
        period: { groupId: 1, name: 'Period', dateLabel: '', encounterCount: 1 },
        enemies: [enemy],
        metadata: {
          '1': {
            label: 'Encounter',
            waveCountsBySlot: otherSlot ? { 1: [1], 2: waves } : { 2: waves }
          }
        }
      }
    ]);
    const [position] = node.positions;
    expect([node.node, position.stage, position.wave]).toEqual(labels);
    expect(node.anchorSlot).toBe(mode === 'aa' ? undefined : 2);
    expect(position.directCards).toEqual([enemy]);
  }
);

describe('occurrence node display', () => {
  const season = (mode: EndgameMode, groupId: number, begin?: string): OccurrenceSeason => ({
    mode,
    period: {
      groupId,
      name: 'Same period',
      dateLabel: '',
      encounterCount: 1,
      schedule: begin ? { begin, end: '2030-01-01 00:00:00' } : undefined
    },
    metadata: { 1: { label: 'Same encounter', waveCountsBySlot: { 1: [2, 2], 2: [2] } } },
    enemies: [
      { key: 'only', occurrence: occurrence('Enemy'), ...reference(locator({ mode, groupId })) }
    ]
  });

  it('orders by actual dates and structural IDs independently of the matching titles', () => {
    const start = '2025-01-01 00:00:00';
    const seasons = [
      season('aa', 2),
      season('as', 3, start),
      season('aa', 4),
      season('moc', 3, start),
      season('pf', 1, '2026-01-01 00:00:00')
    ];
    const moc = seasons[3];
    moc.enemies.unshift({
      ...moc.enemies[0],
      key: 'other',
      ...reference(locator({ groupId: 3, battleSlot: 2 }), { battle: 1 })
    });
    expect(
      groupOccurrenceNodes(seasons).map((n) => [n.mode, n.period.groupId, n.battleSlot])
    ).toEqual([
      ['pf', 1, 1],
      ['moc', 3, 1],
      ['moc', 3, 2],
      ['as', 3, 1],
      ['aa', 4, 1],
      ['aa', 2, 1]
    ]);
  });

  it('shares a wave across hits and hosts but separates stages, repeated monsters and local wave numbers', () => {
    const as = season('as', 1);
    const first = as.enemies[0];
    const hit = (key: string, monsterId: number, card: number, stage = 0, wave = 0) => ({
      key,
      occurrence: occurrence(key),
      ...reference(
        locator({
          mode: 'as',
          monsterId,
          // A stage configuration can be referenced twice in a single battle.
          stageId: 10,
          wave: { kind: 'fixed', number: wave + 1 }
        }),
        { card, stage, wave }
      )
    });
    const summon = (id: number, card: number) => ({
      ...hit('summon' + id, id, card),
      host: { monsterId: id, name: 'Same host name' }
    });
    as.enemies = [
      hit('stage2', 1, 0, 1),
      summon(6, 3),
      hit('wave2', 1, 0, 0, 1),
      hit('second', 2, 1),
      summon(5, 2),
      first
    ];
    const [node] = groupOccurrenceNodes([as]);
    expect(
      node.positions.map((p) => [
        p.stage,
        p.wave,
        p.directCards.map((c) => c.key),
        p.summonedGroups.map((g) => [g.host.monsterId, g.cards.map((c) => c.key)])
      ])
    ).toEqual([
      [
        1,
        1,
        ['only', 'second'],
        [
          [5, ['summon5']],
          [6, ['summon6']]
        ]
      ],
      [1, 2, ['wave2'], []],
      [2, 1, ['stage2'], []]
    ]);
    expect(as.enemies[0].key).toBe('stage2');
  });
});

it.each(['zh-CN', 'en'] as const)('chooses one encounter title per mode (%s)', (locale) => {
  const options = { locale };
  const floor: EndgameEncounter = {
    id: '777',
    configId: 777,
    ordinal: 12,
    name: 'Localized floor',
    variant: 'floor',
    battles: []
  };
  const title = (mode: EndgameMode, encounter = floor, useName = true) =>
    getEndgameSearchEncounterLabel(mode, encounter, locale, useName);
  expect(title('moc')).toBe(m.endgame_local_stage_current({ label: 12 }, options));
  expect(title('moc', { ...floor, ordinal: undefined })).toBe(floor.name);
  expect(title('pf')).toBe(m.endgame_local_difficulty_label({ number: 12 }, options));
  expect(title('as', { ...floor, ordinal: 4 })).toBe(
    m.endgame_local_difficulty_label({ number: '04' }, options)
  );
  expect(title('as', { ...floor, ordinal: undefined })).toBe(floor.name);
  expect(title('as', { ...floor, name: undefined })).toBe(title('pf'));
  const king = { ...floor, variant: 'boss-normal' as const, name: 'Localized King' };
  expect(title('aa', king)).toBe(king.name);
  expect(title('aa', king, false)).toBe(m.endgame_search_king({}, options));
  expect(title('aa', { ...king, variant: 'boss-hard' }, false)).toBe(
    m.endgame_search_ruinous_king({}, options)
  );
});

describe('Search V2', () => {
  it('ranks an exact string ID first while retaining numeric name hits and shared IDs', () => {
    const exact = document('0012', 'Zeta 0012');
    const docs = [
      document('1', 'Alpha 0012'),
      document('2', 'Alpha 0012'),
      document('0042', 'Other'),
      exact,
      { ...exact, key: 'enemy:0012', target: { kind: 'enemy', id: '0012' } } as const
    ];
    const characters = docs.slice(0, -1).map(({ target, canonicalName }) => ({
      id: target.id,
      name: canonicalName
    }));
    const enemy = { ...catalogs.enemies[0], id: '0012' };
    const service = createGlobalSearchService(bundle(docs), {
      ...emptyCatalogs(),
      characters,
      enemies: [enemy]
    });
    const result = service.search(' 0012 ');
    expect(result.results.characters.map(({ id }) => id)).toEqual(['0012', '1', '2']);
    expect(result.results.enemies).toEqual([{ entry: enemy, exactId: true }]);
    expect(result.evidence.map(({ matchKind }) => matchKind)).toEqual([
      'id',
      'id',
      'contains',
      'contains'
    ]);
    expect(service.search('0042').results.characters).toEqual([characters[2]]);
    for (const query of ['42', '00042', '00-42', '００４２'])
      expect(service.search(query).evidence).toEqual([]);

    const overview = overviewSearch(' 0012 ');
    expect(
      characters
        .filter(overview.matches)
        .sort(overview.compareId)
        .map(({ id }) => id)
    ).toEqual(['0012', '1', '2']);
    expect(characters.filter(overviewSearch('42').matches)).toEqual([]);
    expect(characters.filter(overviewSearch('other').matches)).toEqual([characters[2]]);
  });

  it('matches period names and exact group IDs across all four modes', () => {
    const modes = ENDGAME_MODES.map((mode, index) => ({
      mode,
      label: mode,
      description: '',
      periods: [
        {
          groupId: 123,
          name: 'Silver · <unbreak>Storm</unbreak>',
          dateLabel: '',
          encounterCount: 2,
          status: (['current', 'historical', 'upcoming', 'unknown'] as const)[index]
        }
      ]
    }));
    for (const query of ['Silver Storm', ' 123 '])
      expect(matchEndgamePeriods(modes, query).map(({ mode }) => mode)).toEqual(ENDGAME_MODES);
    for (const query of ['', '12', '0123', '1-23'])
      expect(matchEndgamePeriods(modes, query)).toEqual([]);
  });

  it('normalizes only explicit separators and preserves significant punctuation', () => {
    for (const separator of [' ', '·', '•', '・', '—', '_', '-', '/'])
      expect(normalizeSearch(`丹恒${separator}饮月`)).toBe('丹恒饮月');
    expect(normalizeSearch('ＡＢＣ')).toBe('abc');
    expect(normalizeSearch(' March 7th ')).toBe('march7th');
    expect(normalizeSearch('（完整）@official.LV.999「、」')).toBe('(完整)@official.lv.999「、」');
    expect(normalizeSearchLabel('银狼LV.<unbreak>999</unbreak>')).toBe('银狼lv.999');
    expect(normalizeSearch('<unbreak>ABC</unbreak>')).toBe('<unbreak>abc<unbreak>');
    for (const value of ['', ' —_/- ', '丹恒•饮月', 'ＡＢＣ', '(污染)'])
      expect(normalizeSearch(normalizeSearch(value))).toBe(normalizeSearch(value));
    expect(normalizeSearch(' —_/- ')).toBe('');
  });

  it('directly returns original catalog models for the supported search domains', () => {
    expect(index.schemaVersion).toBe(3);
    expect(index.locale).toBe('zh-CN');
    const service = createGlobalSearchService(index, catalogs);
    const kafka = service.search('卡芙卡').results.characters[0];
    expect(kafka).toBe(catalogs.characters.find(({ id }) => id === kafka.id));
    expect(service.search('march').results.characters).toEqual([]);
    expect(service.search('锋镝').results.lightCones[0].id).toBe('20000');
    expect(service.search('银鬃尉官').results.enemies).toHaveLength(4);
    expect(
      service
        .search('同谐主')
        .results.characters.map(({ id }) => id)
        .sort()
    ).toEqual(['8005', '8006']);
    expect(service.search('{NICKNAME}').results.characters).toEqual([]);
  });

  it('matches the independent oracle for actual names and arbitrary inner substrings', () => {
    const engine = createFlexSearchAdapter(index.documents.map(normalizeSearchDocument));
    const queries = new Set([
      '',
      ' — ',
      '不存在的搜索词',
      '三月七',
      '丹恒',
      '丹恒饮月',
      '银鬃尉官',
      '的',
      '者',
      '@official',
      'lv.999'
    ]);
    for (const doc of index.documents) {
      const label = normalizeSearchLabel(doc.canonicalName);
      queries.add(label);
      queries.add(label.slice(1, -1));
    }
    for (const query of queries)
      expect(engine.search(normalizeSearch(query)), query).toEqual(oracle(index.documents, query));
  }, 30_000);

  it.each([81, 101, 1205])(
    'keeps every key through engine, ranking and service for %i matches',
    (count) => {
      const docs = Array.from({ length: count }, (_, i) =>
        document(String(i), `测试${i}`, ['官方测试'], ['玩家测试'])
      );
      const models = {
        ...emptyCatalogs(),
        characters: docs.map((doc, i) => ({ id: String(i), name: doc.canonicalName, rarity: 5 }))
      };
      const service = createGlobalSearchService(bundle(docs), models);
      const result = service.search('测试');
      expect(new Set(result.results.characters.map(({ id }) => `character:${id}`))).toEqual(
        oracle(docs, '测试')
      );
      expect(result.evidence).toHaveLength(count);
      expect(result.unavailable).toBe(false);
    }
  );

  it('orders all nine rank classes pairwise and independently of insertion order', () => {
    const docs: SearchDocument[] = [];
    for (const [quality, label] of ['测试', '测试后缀', '前缀测试后缀'].entries()) {
      docs.push(document(String(quality * 3), label));
      docs.push(document(String(quality * 3 + 1), '别名目标甲', [label]));
      docs.push(document(String(quality * 3 + 2), '别名目标乙', [], [label]));
    }
    const models = {
      ...emptyCatalogs(),
      characters: docs.map((doc) => ({
        id: doc.key.split(':')[1],
        name: doc.canonicalName,
        rarity: 5
      }))
    };
    for (let a = 0; a < 9; a++)
      for (let b = a + 1; b < 9; b++) {
        const result = createGlobalSearchService(bundle([docs[b], docs[a]]), models).search('测试');
        expect(result.evidence.map(searchRankClass)).toEqual([a, b]);
      }
    const expected = createGlobalSearchService(bundle(docs), models).search('测试').evidence;
    // Fixed-seed shuffle, reproducible while exercising changing insertion order.
    let seed = 17;
    for (let round = 0; round < 10; round++) {
      const shuffled = [...docs];
      for (let i = shuffled.length - 1; i > 0; i--) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const j = seed % (i + 1);
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      expect(createGlobalSearchService(bundle(shuffled), models).search('测试').evidence).toEqual(
        expected
      );
    }
    const evidence = bestSearchEvidence(
      normalizeSearchDocument(document('best', '测试', ['测试'], ['测试'])),
      '测试'
    );
    expect(evidence?.nameKind).toBe('canonical');
  });

  it('keeps same-name and conflicting aliases across identities and kinds without duplicate cards', () => {
    const docs = [
      document('a', '测试'),
      document('b', '测试'),
      document('c', '别名目标', ['测试'], ['测试', '测试'])
    ];
    docs.push({
      key: 'enemy:a',
      target: { kind: 'enemy', id: 'a' },
      canonicalName: '测试',
      officialAliases: [],
      playerAliases: []
    });
    const models = {
      ...emptyCatalogs(),
      characters: ['a', 'b', 'c'].map((id) => ({ id, name: id, rarity: 5 })),
      enemies: [{ ...catalogs.enemies[0], name: '测试' }]
    };
    docs[3] = {
      ...docs[3],
      key: `enemy:${models.enemies[0].id}`,
      target: { kind: 'enemy', id: models.enemies[0].id }
    };
    const result = createGlobalSearchService(bundle(docs), models).search('测试');
    expect(result.results.characters.map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(result.results.enemies).toHaveLength(1);
  });

  it('returns empty/no-result and signals corrupt target/index without crashing', () => {
    const service = createGlobalSearchService(index, catalogs);
    for (const q of ['', ' — ', '不存在的搜索词']) expect(service.search(q).evidence).toEqual([]);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(
        createGlobalSearchService(bundle([document('missing', '测试')]), emptyCatalogs()).search(
          '测试'
        ).unavailable
      ).toBe(true);
      const broken = { ...bundle([]), normalizationVersion: -1 };
      expect(createGlobalSearchService(broken, emptyCatalogs()).search('测试').unavailable).toBe(
        true
      );
      expect(log).toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  it('Endgame exact and partial targets coexist; duplicate localized labels keep stable identities', () => {
    const b = bundle([]);
    b.endgameTargets = ['敌人', '敌人甲', '前敌人', '敌 人'].map((name, i) => ({
      id: String(i),
      name,
      occurrences: []
    }));
    b.documents = b.endgameTargets.map((entry) => ({
      key: `endgame:${entry.id}`,
      target: { kind: 'endgame', id: entry.id },
      canonicalName: entry.name,
      officialAliases: [],
      playerAliases: []
    }));
    const fetch = vi.fn();
    const result = createGlobalSearchService(b, emptyCatalogs(), fetch).search('敌人');
    expect(new Set(result.endgameMatches.map(({ id }) => id))).toEqual(
      new Set(['0', '1', '2', '3'])
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('retries failed shards, shares pending requests and dedupes by locator, not MonsterID', async () => {
    const firstLocator = locator();
    const secondLocator = locator({ stageId: 11 });
    const entry = {
      id: 'a',
      name: '敌人',
      occurrences: [reference(firstLocator), reference(secondLocator, { stage: 1 })]
    };
    const shard: EndgameOccurrenceShard = {
      schemaVersion: 4,
      locale: 'zh-CN',
      target: { kind: 'endgame', id: 'a' },
      periods: [
        {
          mode: 'moc',
          period: {
            groupId: 1,
            name: '赛期',
            dateLabel: '',
            encounterCount: 1
          }
        }
      ],
      occurrences: {
        [endgameOccurrenceLocatorKey(firstLocator)]: {
          key: endgameOccurrenceLocatorKey(firstLocator),
          occurrence: occurrence('敌人'),
          level: 80
        },
        [endgameOccurrenceLocatorKey(secondLocator)]: {
          key: endgameOccurrenceLocatorKey(secondLocator),
          occurrence: occurrence('敌人'),
          level: 90
        }
      }
    };
    const fetch = vi.fn().mockRejectedValueOnce(new Error('transient')).mockResolvedValue(shard);
    const expand = createEndgameSearchExpander(fetch);
    expect((await expand([entry])).unavailable).toBe(true);
    const [a, b] = await Promise.all([expand([entry, entry]), expand([entry])]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(a.unavailable).toBe(false);
    expect(a.results.memoryOfChaos[0].enemies).toHaveLength(2);
    expect(b.results).toEqual(a.results);
  });

  it('retains successful occurrence groups when a matched template shard fails', async () => {
    const positions = [
      reference(locator({ encounterId: 'knight:one', mode: 'aa', monsterId: 777 })),
      reference(locator({ encounterId: 'knight:one', mode: 'aa', monsterId: 778 }), { card: 1 }),
      reference(
        locator({
          encounterId: 'knight:one',
          mode: 'aa',
          monsterId: 777,
          wave: { kind: 'spawn-sequence', infiniteWaveId: 542 }
        }),
        { wave: 1 }
      ),
      reference(locator({ encounterId: 'king:hard', mode: 'aa', monsterId: 777 }), { encounter: 1 })
    ];
    const targets = [
      { id: '700', name: 'Fixture 700', occurrences: positions },
      { id: '701', name: 'Fixture 700 variant', occurrences: [] },
      { id: '702', name: 'Unmatched', occurrences: [] }
    ];
    const docs = targets.map(({ id, name }) => ({
      ...document(id, name),
      key: `endgame:${id}`,
      target: { kind: 'endgame', id } as const
    }));
    const shard: EndgameOccurrenceShard = {
      schemaVersion: 4,
      locale: 'zh-CN',
      target: { kind: 'endgame', id: '700' },
      periods: [
        {
          mode: 'aa',
          period: { groupId: 1, name: 'Fixture period', dateLabel: '', encounterCount: 2 }
        }
      ],
      occurrences: Object.fromEntries(
        positions.map(({ locator }) => {
          const key = endgameOccurrenceLocatorKey(locator);
          return [key, { key, occurrence: occurrence('Fixture 700'), level: 80 }];
        })
      )
    };
    const fetchShard = vi.fn(async (id: string) => {
      if (id === '700') return shard;
      throw new Error('unavailable');
    });
    const search = createEndgameOccurrenceSearch(
      { ...bundle(docs), endgameTargets: targets },
      fetchShard
    );
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const result = await search('700');
      expect(result.unavailable).toBe(true);
      const enemies = result.results.anomalyArbitration[0].enemies;
      expect(enemies.map(({ locator }) => locator)).toEqual(
        positions.map(({ locator }) => locator)
      );
      const nodes = groupOccurrenceNodes([
        { ...result.results.anomalyArbitration[0], mode: 'aa', metadata: {} }
      ]);
      expect(nodes.map(({ encounterId }) => encounterId)).toEqual(['knight:one', 'king:hard']);
      expect(nodes[0].positions.map(({ wave, directCards }) => [wave, directCards.length])).toEqual(
        [
          [1, 2],
          [2, 1]
        ]
      );
      expect(fetchShard.mock.calls).toEqual([
        ['700', 'zh-CN'],
        ['701', 'zh-CN']
      ]);
      expect(Object.values((await search('777')).results).flat()).toEqual([]);
      await search('Fixture 700');
      expect(fetchShard.mock.calls.filter(([id]) => id === '700')).toHaveLength(1);
      expect(fetchShard.mock.calls.filter(([id]) => id === '701')).toHaveLength(2);
    } finally {
      log.mockRestore();
    }
  });

  it('rejects the obsolete temporal shard contract', async () => {
    const expand = createEndgameSearchExpander(
      async () =>
        ({
          schemaVersion: 2,
          locale: 'zh-CN',
          target: { kind: 'endgame', id: 'old' },
          periods: [],
          occurrences: {}
        }) as unknown as EndgameOccurrenceShard
    );
    expect((await expand([{ id: 'old', name: 'Fixture', occurrences: [] }])).unavailable).toBe(
      true
    );
  });

  it('keeps locator identity independent from display order and browser shard caches locale-scoped', async () => {
    const stable = locator();
    expect(endgameOccurrenceLocatorKey(reference(stable).locator)).toBe(
      endgameOccurrenceLocatorKey(reference(stable, { encounter: 99, card: 42 }).locator)
    );
    const entry = { id: '2', name: '敌人', occurrences: [] };
    const fetchShard = vi.fn(async (targetId: string, locale: 'zh-CN' | 'en') => ({
      schemaVersion: 4 as const,
      locale,
      target: { kind: 'endgame' as const, id: targetId },
      periods: [],
      occurrences: {}
    }));
    const zh = createEndgameSearchExpander(fetchShard, 'zh-CN');
    const en = createEndgameSearchExpander(fetchShard, 'en');
    await zh([entry]);
    await zh([entry]);
    await en([entry]);
    await en([entry]);
    expect(fetchShard.mock.calls).toEqual([
      ['2', 'zh-CN'],
      ['2', 'en']
    ]);
  });

  it('Endgame 只匹配敌人名，按模式/赛期/occurrence 排序且缓存分片', async () => {
    const endgameIndex: GlobalSearchIndex = {
      ...bundle([]),
      endgameTargets: [
        {
          id: 'boss',
          name: '迷惘之渊的裁定者',
          occurrences: [
            reference(locator({ mode: 'as', groupId: 3010, encounterId: 'old' })),
            reference(locator({ mode: 'as', groupId: 3018, encounterId: 'second', monsterId: 2 }), {
              encounter: 1,
              card: 1
            }),
            reference(locator({ mode: 'as', groupId: 3018, encounterId: 'first' }))
          ]
        }
      ]
    };
    endgameIndex.documents = endgameIndex.endgameTargets.map((entry) => ({
      key: `endgame:${entry.id}`,
      target: { kind: 'endgame', id: entry.id },
      canonicalName: entry.name,
      officialAliases: [],
      playerAliases: []
    }));
    const period = (groupId: number) => ({
      groupId,
      name: groupId === 3018 ? '遗忘冽风' : '旧赛期',
      dateLabel: '',
      encounterCount: 2
    });
    const [oldRef, secondRef, firstRef] = endgameIndex.endgameTargets[0].occurrences;
    const shard: EndgameOccurrenceShard = {
      schemaVersion: 4,
      locale: 'zh-CN',
      target: { kind: 'endgame', id: 'boss' },
      periods: [
        { mode: 'as', period: period(3018) },
        { mode: 'as', period: period(3010) }
      ],
      occurrences: {
        [endgameOccurrenceLocatorKey(oldRef.locator)]: {
          key: 'old',
          occurrence: occurrence('迷惘之渊的裁定者'),
          level: 90
        },
        [endgameOccurrenceLocatorKey(secondRef.locator)]: {
          key: 'second',
          occurrence: occurrence('迷惘之渊的裁定者'),
          level: 90
        },
        [endgameOccurrenceLocatorKey(firstRef.locator)]: {
          key: 'first',
          occurrence: occurrence('迷惘之渊的裁定者'),
          level: 60
        }
      }
    };
    const fetchShard = vi.fn(async () => shard);
    const service = createGlobalSearchService(
      endgameIndex,
      {
        characters: [],
        lightCones: [],
        relics: [],
        enemies: []
      },
      fetchShard
    );
    expect(service.search('遗忘冽风').endgameMatches).toEqual([]);
    const matches = service.search('迷惘之渊 的裁定者').endgameMatches;
    const first = await service.expandEndgame(matches);
    await service.expandEndgame(matches);
    expect(fetchShard).toHaveBeenCalledTimes(1);
    expect(first.results.apocalypticShadow.map(({ period }) => period.groupId)).toEqual([
      3018, 3010
    ]);
    expect(first.results.apocalypticShadow[0].enemies.map(({ key }) => key)).toEqual([
      'first',
      'second'
    ]);
  });
});

describe('Monster search within a Template', () => {
  const entry = {
    id: '100',
    name: 'Ice Edge',
    type: 'Minion',
    camp: { id: '99', sortId: 99, name: 'Fixture camp' },
    representative: { monsterId: '100', weaknesses: [] },
    variants: [
      { monsterId: '100', name: 'Ice Edge' },
      { monsterId: '101', name: 'Ice Edge Illusion' },
      { monsterId: '102', name: 'IPC Guard' },
      { monsterId: '103', name: 'IPC Guard' },
      { monsterId: '104', name: 'Security' }
    ]
  };
  it('keeps one result across Template, variant and exact ID matches', () => {
    const index = bundle([
      {
        key: 'enemy:100',
        target: { kind: 'enemy', id: '100' },
        canonicalName: entry.name,
        officialAliases: ['Ice Edge Illusion', 'IPC Guard', 'Security'],
        playerAliases: []
      }
    ]);
    const search = createGlobalSearchService(index, {
      ...emptyCatalogs(),
      enemies: [entry]
    }).search;
    for (const query of ['Ice Edge', 'IPC Guard']) {
      expect(search(query).results.enemies).toMatchObject([{ entry, exactId: false }]);
      expect(search(query).results.enemies[0].variant).toBeUndefined();
    }
    expect(matchEnemy(entry, 'Security')?.variant?.monsterId).toBe('104');
    expect(search('Security').results.enemies[0].variant?.monsterId).toBe('104');
    expect(search('103').results.enemies).toEqual([
      { entry, variant: entry.variants[3], exactId: true }
    ]);
    expect(search('10').results.enemies).toEqual([]);
  });
});
