import { format } from 'prettier';
import { readFileSync as read, writeFileSync, readdirSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import assert from 'node:assert/strict';
import { buildGroupView, ENDGAME_MODES } from '../../../../src/lib/domain/endgame-view.ts';
import { endgameOccurrenceLocatorKey as key } from '../../../../src/lib/domain/search-index.ts';
import { getEndgameSearchEncounterLabel as label } from '../../../../src/lib/i18n/endgame.ts';

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { unflatten } = createRequire(require.resolve('@sveltejs/kit/package.json'))('devalue');
const json = (p) => JSON.parse(read(p));
const size = (x) => {
  const bytes = Buffer.isBuffer(x) ? x : Buffer.from(JSON.stringify(x));
  return [
    bytes.length,
    gzipSync(bytes, { level: 6 }).length,
    brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length
  ];
};
const stats = (rows) => {
  let result = { count: rows.length };
  for (const [i, unit] of ['raw', 'gzip', 'br'].entries()) {
    const ordered = Object.entries(rows).sort((a, b) => a[1][i] - b[1][i]);
    result[unit] = {
      total: rows.reduce((n, b) => n + b[i], 0),
      percentiles: [0.5, 0.9, 0.95, 0.99, 1].map(
        (p) => ordered[Math.ceil(p * rows.length) - 1][1][i]
      ),
      maxIndex: +ordered.at(-1)[0]
    };
  }
  return result;
};
const manifest = json('src/lib/generated/manifest.json');
assert.equal(manifest.sourceCommit, json('upstream.lock.json').turnBasedGameData.commit);
const output = { source: manifest.sourceCommit, revision: manifest.dataRevision };
const compact = ({ hp, speed, toughness, count, monsterId, voracityLevel }) => ({
  monsterId,
  voracityLevel,
  hp,
  speed,
  toughness,
  count
});
for (const locale of ['zh-CN', 'en']) {
  const root = 'build/' + (locale === 'en' ? 'en/' : '');
  const pub = 'build/generated/' + locale + '/';
  const bytes = read(pub + 'search.json');
  assert(bytes.equals(read('static/generated/' + locale + '/search.json')));
  const index = JSON.parse(bytes);
  assert.equal(index.sourceCommit, manifest.sourceCommit);
  const variants = new Map(),
    metadata = {},
    groups = {},
    summons = {},
    periods = {};
  for (const mode of ENDGAME_MODES) {
    for (const g of json('src/lib/generated/views/' + locale + '/endgame/' + mode + '.json')
      .groups) {
      const v = buildGroupView(g, [], new Map());
      const page = unflatten(
        json(root + 'endgame/' + mode + '/' + g.groupId + '/__data.json').nodes.at(-1).data
      ).group;
      const targets = (group) =>
        group.encounters.flatMap((e) =>
          e.battles.flatMap((b) =>
            b.stages.flatMap((s) =>
              s.waves.flatMap((w) =>
                w.enemies.map((h) => [
                  h.monsterId,
                  h.summonTargets?.map(({ level, enemy }) => [
                    level,
                    enemy.monsterTemplateId,
                    compact(enemy)
                  ])
                ])
              )
            )
          )
        );
      assert.deepEqual(targets(v), targets(page));
      const k = mode + ':' + g.groupId;
      for (const e of g.encounters) {
        metadata[k + ':' + e.id] = {
          label: label(mode, e, locale, !g.encounters.some((x) => x !== e && x.name === e.name)),
          waveCountsBySlot: Object.fromEntries(
            e.battles.map((b) => [b.slot, b.stages.map((s) => s.waveModel.waves.length)])
          )
        };
      }
      groups[k] = v.encounters;
    }
  }
  const dir = pub + 'endgame-occurrences/';
  assert.deepEqual(readdirSync(dir).sort(), index.endgameTargets.map((t) => t.id).sort());
  const sets = { base: [], A: [], B: [], C: [], D: [], withSummons: [] };
  const shardIds = [],
    availability = {};
  const add = (name, obj) => sets[name].push(size(obj));
  const subset = (rows, source, byEncounter) =>
    Object.fromEntries(
      [
        ...new Set(
          rows.map(
            ({ locator: l }) => l.mode + ':' + l.groupId + (byEncounter ? ':' + l.encounterId : '')
          )
        )
      ].map((k) => [k, source[k]])
    );
  for (const { id, name, occurrences: refs } of index.endgameTargets) {
    const raw = read(dir + id),
      base = JSON.parse(raw);
    shardIds.push([id, name]);
    for (const p of base.periods) periods[p.mode + ':' + p.period.groupId] = p;
    add('base', raw);
    const encounters = subset(refs, metadata, true);
    const header = { locale, id, version: 1, encounters };
    add('A', { ...header, refs });
    add('B', { ...base, encounters, refs });
    const rows = [],
      rich = [];
    for (const { locator: l, order: o } of refs) {
      const item = base.occurrences[key(l)];
      const host =
        groups[l.mode + ':' + l.groupId][o.encounter].battles[o.battle].stages[o.stage].waves[
          o.wave
        ].enemies[o.card];
      assert.equal(host.monsterId, l.monsterId);
      const entry = { locator: l, order: o, level: item.level };
      rows.push({ ...entry, ...compact(item.occurrence) });
      const card = { ...item.occurrence };
      delete card.identity;
      rich.push({ ...entry, card });
      for (const { enemy, level } of host.summonTargets ?? []) {
        (summons[enemy.monsterTemplateId] ??= []).push({
          ...entry,
          level,
          host: host.name,
          relation: 'summon',
          ...compact(enemy)
        });
      }
    }
    const shared = { ...header, periods: base.periods };
    add('C', { ...shared, rows: rich });
    add('D', { ...shared, rows });
    variants.set(id, rows);
    availability[id] = rows.length;
  }
  const allIds = [...new Set([...variants.keys(), ...Object.keys(summons)])];
  for (const id of allIds) {
    const rows = [...(variants.get(id) ?? []), ...(summons[id] ?? [])];
    add('withSummons', {
      locale,
      id,
      version: 1,
      encounters: subset(rows, metadata, true),
      periods: Object.values(subset(rows, periods, false)),
      rows
    });
  }
  const enemyIds = index.documents.filter((d) => d.target.kind === 'enemy').map((d) => d.target.id);
  const files = {};
  for (const type of ['index.html', '__data.json']) {
    files['search/' + type] = size(read(root + 'search/' + type));
    files['enemies/' + type] = stats(
      enemyIds.map((id) => {
        const page = read(root + 'enemies/' + id + '/' + type);
        if (type === '__data.json') assert(page.includes(manifest.dataRevision.slice(0, 8)));
        return size(page);
      })
    );
  }
  const summaries = {};
  for (const [kind, values] of Object.entries(sets)) {
    const summary = stats(values);
    for (const u of ['raw', 'gzip', 'br']) {
      const x = summary[u];
      x.max = shardIds[x.maxIndex] ?? allIds[x.maxIndex];
      delete x.maxIndex;
    }
    summaries[kind] = summary;
  }
  for (const file of Object.values(files))
    if (file.count)
      for (const u of ['raw', 'gzip', 'br']) {
        file[u].maxId = enemyIds[file[u].maxIndex];
        delete file[u].maxIndex;
      }
  output[locale] = {
    files,
    bundle: size(bytes),
    logical: size(index),
    withoutRefs: size({
      ...index,
      endgameTargets: index.endgameTargets.map(({ id, name }) => ({ id, name }))
    }),
    availability: size(availability),
    metadata: size(metadata),
    relations: Object.values(summons).flat().length,
    summaries
  };
}
writeFileSync(
  new URL('../evidence/size.json', import.meta.url),
  await format(JSON.stringify(output), { parser: 'json', printWidth: 100 })
);
