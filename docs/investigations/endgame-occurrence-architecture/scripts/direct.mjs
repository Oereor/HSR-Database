// Run from HSR-Database root with node --import tsx.
import { format } from 'prettier';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import {
  ENDGAME_MODES,
  occurrenceIdentity,
  buildOccurrenceView,
  resolveEndgameEnemyReference
} from '../../../../src/lib/domain/endgame-view.ts';
import { endgameOccurrenceLocatorKey as keyFor } from '../../../../src/lib/domain/search-index.ts';
import {
  createEndgameSearchExpander,
  endgameSearchSeasonsForMode
} from '../../../../src/lib/search/endgame.ts';
const require = createRequire(import.meta.url);
const { unflatten } = createRequire(require.resolve('@sveltejs/kit/package.json'))('devalue');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const output = (file, data) =>
  writeFileSync(new URL('../evidence/direct-' + file, import.meta.url), data + '\n');
const distributions = (vs) => {
  vs.sort((a, b) => a - b);
  return [0.5, 0.9, 0.95, 0.99, 1].map((q) => vs[Math.ceil(vs.length * q) - 1]);
};
const summary = {},
  samples = [],
  templates = [];
let neutral;
for (const locale of ['zh-CN', 'en']) {
  const views = 'src/lib/generated/views/' + locale;
  const enemyDir = views + '/details/enemies/';
  const enemies = new Map(
    readdirSync(enemyDir)
      .filter((x) => x.endsWith('.json'))
      .sort()
      .map((f) => {
        const { template, monsters, defaultMonsterId } = read(enemyDir + f);
        return [
          template.monsterTemplateId,
          {
            template,
            defaultMonsterId,
            monsters: monsters.map(({ monsterId, name, weaknesses }) => ({
              monsterId,
              name,
              weaknesses
            }))
          }
        ];
      })
  );
  const root = 'build/generated/' + locale;
  const targets = read(root + '/search.json').endgameTargets;
  const shards = root + '/endgame-occurrences/';
  assert.deepEqual(readdirSync(shards).sort(), targets.map((t) => t.id).sort());
  const expand = createEndgameSearchExpander((id) => read(shards + id), locale);
  const { results, unavailable } = await expand(targets);
  assert.equal(unavailable, false);
  const refs = new Map(),
    byMode = {},
    trace = [],
    summons = new Set();
  for (const mode of ENDGAME_MODES) {
    const groups = read(views + '/endgame/' + mode + '.json').groups.sort(
      (a, b) => b.groupId - a.groupId
    );
    const ordered = [];
    const n = {
      groups: groups.length,
      encounters: 0,
      battles: 0,
      stages: 0,
      waves: 0,
      placements: 0,
      cards: 0,
      attrs: {},
      fixedMultiple: 0,
      spawnCollapsed: 0
    };
    const add = (prop, value) => {
      let counts = (n.attrs[prop] ??= {});
      counts[value] = (counts[value] ?? 0) + 1;
    };
    byMode[mode] = n;
    for (const g of groups) {
      const groupId = g.groupId;
      const page = read(
        'build/' +
          (locale === 'en' ? 'en/' : '') +
          'endgame/' +
          mode +
          '/' +
          groupId +
          '/__data.json'
      );
      const view = unflatten(page.nodes.at(-1).data).group;
      assert.equal(view.period.groupId, groupId);
      assert.equal(view.encounters.length, g.encounters.length);
      for (const [encounter, e] of g.encounters.entries()) {
        n.encounters++;
        const ev = view.encounters[encounter];
        assert.equal(e.id, ev.id);
        assert.equal(e.battles.length, ev.battles.length);
        for (const [battle, b] of e.battles.entries()) {
          n.battles++;
          const bv = ev.battles[battle];
          assert.equal(bv.slot, b.slot);
          assert.equal(bv.stages.length, b.stages.length);
          for (const [stage, s] of b.stages.entries()) {
            n.stages++;
            const sv = bv.stages[stage];
            assert.equal(sv.level, s.level);
            assert.equal(sv.key, s.stageId + '-' + stage);
            assert.equal(sv.waves.length, s.waveModel.waves.length);
            for (const [wave, w] of s.waveModel.waves.entries()) {
              n.waves++;
              add('waveKind', s.waveModel.kind);
              const kind = s.waveModel.kind,
                fixed = kind === 'fixed';
              const raw = fixed ? w.enemies : w.monsterGroups.flatMap((x) => x.orderedEnemies);
              n.placements += raw.length;
              for (const enemy of raw)
                for (const t of enemy.summonTargets ?? []) summons.add(String(t.monsterTemplateId));
              const merged = Map.groupBy(raw, (x) => x.monsterId);
              const cards = sv.waves[wave].enemies;
              assert.equal(merged.size, cards.length);
              assert.deepEqual(
                [...merged.keys()],
                cards.map((c) => c.monsterId)
              );
              if (!fixed) n.spawnCollapsed += raw.length - cards.length;
              for (const [card, item] of cards.entries()) {
                n.cards++;
                const { monsterId, monsterTemplateId } = item;
                const batch = merged.get(monsterId),
                  x = batch[0];
                assert.equal(new Set(batch.map(occurrenceIdentity)).size, 1);
                assert.equal(x.monsterTemplateId, monsterTemplateId);
                const id = String(monsterTemplateId);
                const target = enemies.get(id);
                const ref = resolveEndgameEnemyReference(target, monsterId);
                assert.ok(
                  existsSync(
                    'build/' + (locale === 'en' ? 'en/' : '') + 'enemies/' + id + '/index.html'
                  )
                );
                const { portraitUrl, ...direct } = item;
                delete direct.summonTargets;
                assert.deepEqual(
                  direct,
                  buildOccurrenceView(x, ref, fixed ? batch.length : undefined)
                );
                const locator = {
                  mode,
                  groupId,
                  encounterId: e.id,
                  battleSlot: b.slot,
                  stageId: s.stageId,
                  wave: fixed ? { kind, number: w.wave } : { kind, infiniteWaveId: w.waveId },
                  monsterId
                };
                const key = keyFor(locator);
                const order = { encounter, battle, stage, wave, card };
                ordered.push(key);
                if (!refs.has(id)) refs.set(id, []);
                refs.get(id).push({
                  locator,
                  order,
                  grid: {
                    key,
                    occurrence: { ...direct, ...(portraitUrl ? { portraitUrl } : {}) },
                    level: s.level
                  },
                  period: view.period
                });
                trace.push([
                  key,
                  order,
                  id,
                  s.level,
                  batch.length,
                  item.hp,
                  item.speed,
                  item.toughness,
                  item.voracityLevel,
                  x.mechanics.effectiveTotalHpStatus,
                  x.mechanics.sharedHp
                ]);
                if (fixed && batch.length > 1) n.fixedMultiple++;
                const status = (v) =>
                  v.status === 'resolved' ? v.status : v.status + '/' + v.reason;
                add('level', Number.isFinite(s.level) ? 'available' : 'missing');
                add('hp', status(x.hp.final));
                add('hpDisplay', item.hp.display);
                add('phases', x.hp.phases?.length ?? 'none');
                add(
                  'phaseValues',
                  x.hp.phases?.some((p) => p.maxHp === undefined)
                    ? 'incomplete'
                    : x.hp.phases?.length
                      ? 'complete'
                      : 'none'
                );
                add('sharedFlag', x.mechanics.sharedHp);
                add('total', x.mechanics.effectiveTotalHpStatus);
                add('speed', status(x.speed));
                add('toughness', status(x.toughness.display));
                add('bars', x.toughness.barCount ?? 'missing');
                add('runtimeToughness', x.toughness.runtimeStatus);
                add('voracity', item.voracityLevel !== undefined);
                add('displayedBars', item.toughness.barCount ?? 'missing');
                if (locale === 'zh-CN')
                  samples.push({
                    kind,
                    mode,
                    groupId,
                    period: view.period.name,
                    e: e.id,
                    label: ev.label,
                    slot: b.slot,
                    stage: stage + 1,
                    wave: wave + 1,
                    wid: w.waveId ?? w.wave,
                    id,
                    monsterId,
                    name: item.name,
                    rank: item.rank,
                    count: batch.length,
                    hp: item.hp.display,
                    phases: item.hp.phases?.length,
                    t: item.toughness.roundedPerBar,
                    bars: x.toughness.barCount,
                    sp: item.speed.rounded,
                    total: x.mechanics.effectiveTotalHpStatus
                  });
              }
            }
          }
        }
      }
    }
    assert.deepEqual(
      endgameSearchSeasonsForMode(results, mode).flatMap((p) => p.enemies.map((v) => v.key)),
      ordered
    );
  }
  assert.equal(refs.size, targets.length);
  assert.ok(enemies.has('1002013') && !refs.has('1002013') && !summons.has('1002013'));
  assert.ok(enemies.has('1002011') && !refs.has('1002011') && summons.has('1002011'));
  assert.equal(refs.size + summons.difference(new Set(refs.keys())).size, 270);

  for (const { id, occurrences } of targets) {
    const entries = refs.get(id);
    assert.equal(entries.length, occurrences.length);
    for (const [i, r] of occurrences.entries()) {
      const entry = entries[i];
      assert.deepEqual(r, { locator: entry.locator, order: entry.order });
    }
    const shard = read(shards + id);
    assert.deepEqual(Object.keys(shard.occurrences).sort(), entries.map((a) => a.grid.key).sort());
    for (const { grid } of entries) assert.deepEqual(shard.occurrences[grid.key], grid);
    const periods = [
      ...new Map(
        entries.map(({ locator, period: source }) => {
          const period = { ...source };
          delete period.status;
          return [locator.mode + ':' + locator.groupId, { mode: locator.mode, period }];
        })
      ).values()
    ];
    assert.deepEqual(shard.periods, periods);
  }
  const inventory = [...enemies].map(([id, e]) => [
    id,
    e.defaultMonsterId,
    e.monsters.map((m) => m.monsterId)
  ]);
  if (neutral) {
    assert.deepEqual(inventory, neutral.inventory);
    assert.deepEqual(trace.length, neutral.trace.length);
    trace.forEach((a, i) => assert.deepEqual(a, neutral.trace[i]));
  } else neutral = { inventory, trace };
  for (const mode of [...ENDGAME_MODES, 'all']) {
    const rows = [...enemies].map(([id, enemy]) => {
      const cards = (refs.get(id) ?? []).filter((a) => mode === 'all' || a.locator.mode === mode);
      const mids = new Set(cards.map((c) => String(c.locator.monsterId)));
      return {
        id,
        name: enemy.template.name,
        variants: enemy.monsters.length,
        withRecord: mids.size,
        defaultId: enemy.defaultMonsterId,
        defaultCards: cards.filter((c) => String(c.locator.monsterId) === enemy.defaultMonsterId)
          .length,
        modes: new Set(cards.map((c) => c.locator.mode)).size,
        periods: new Set(cards.map((c) => c.locator.mode + ':' + c.locator.groupId)).size,
        cards: cards.length,
        ...Object.fromEntries(
          ENDGAME_MODES.map((m) => [m, cards.filter((c) => c.locator.mode === m).length])
        )
      };
    });
    const hit = rows.filter((r) => r.cards);
    const totals = {
      templates: hit.length,
      monsterIds: new Set(
        trace
          .filter(([k]) => mode === 'all' || JSON.parse(k)[0] === mode)
          .map(([k]) => JSON.parse(k).at(-1))
      ).size,
      absent: rows.length - hit.length,
      partial: hit.filter((r) => r.withRecord < r.variants).length,
      multiVariant: hit.filter((r) => r.variants > 1).length,
      multiHit: hit.filter((r) => r.withRecord > 1).length,
      noDefault: hit.filter((r) => !r.defaultCards).length,
      multiMode: hit.filter((r) => r.modes > 1).length,
      hitDistribution: distributions(hit.map((r) => r.cards)),
      allDistribution: distributions(rows.map((r) => r.cards)),
      maxId: hit.sort((a, b) => b.cards - a.cards)[0].id
    };
    Object.assign((byMode[mode] ??= {}), totals);
    if (mode === 'all' && locale === 'zh-CN') templates.push(...rows);
  }
  if (locale === 'zh-CN') Object.assign(summary, byMode);
  else assert.deepEqual(byMode, summary);
}
output(
  'summary.json',
  (await format(JSON.stringify(summary), { parser: 'json', printWidth: 100 })).trimEnd()
);
output(
  'templates.tsv',
  [Object.keys(templates[0]).join('\t'), ...templates.map((t) => Object.values(t).join('\t'))].join(
    '\n'
  )
);
const cases = [
  (x) => x.id === '1002020',
  (x) => x.id === '1002020' && x.monsterId !== 1002020,
  (x) => x.id === '8002010',
  (x) => x.mode === 'moc' && x.count > 1,
  (x) => x.mode === 'moc' && x.rank === 'Elite',
  (x) => x.mode === 'moc' && x.sp === '-',
  (x) => x.mode === 'as' && x.hp === 'phases',
  (x) => x.bars === 10,
  (x) => x.mode === 'pf' && x.t === '-',
  (x) => x.mode === 'pf' && x.count >= 20,
  (x) => x.mode === 'aa' && x.kind === 'spawn-sequence' && x.count > 1,
  (x) => x.e.endsWith(':normal'),
  (x) => x.e.endsWith(':hard')
].map((test) => samples.find(test));
output('cases.json', JSON.stringify(cases, null, 2));
