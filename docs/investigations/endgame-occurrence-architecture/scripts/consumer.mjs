import { format } from 'prettier';
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createEndgameSearchExpander } from '../../../../src/lib/search/endgame.ts';
import { endgameOccurrenceLocatorKey } from '../../../../src/lib/domain/search-index.ts';
const require = createRequire(import.meta.url);
const { unflatten } = createRequire(require.resolve('@sveltejs/kit/package.json'))('devalue');
const read = (p) => JSON.parse(readFileSync(p));
const results = {};
for (const locale of ['zh-CN', 'en']) {
  const base = 'build/generated/' + locale + '/';
  const page = (path) =>
    unflatten(
      read('build/' + (locale === 'en' ? 'en/' : '') + path + '/__data.json').nodes.at(-1).data
    );
  const index = read(base + 'search.json');
  assert.deepEqual(page('search').searchIndex, index);
  const { encounterMetadata, modes } = page('endgame');
  const schedule = modes.map(({ mode, periods }) => {
    const known = periods.filter((p) => p.schedule).sort((a, b) => b.groupId - a.groupId);
    return {
      mode,
      unknown: periods.length - known.length,
      inversions: known.flatMap((p, i) =>
        i && known[i - 1].schedule.begin < p.schedule.begin
          ? [[known[i - 1].groupId, p.groupId]]
          : []
      )
    };
  });
  const buckets = [],
    sizes = [];
  for (const t of index.endgameTargets) {
    const modes = Map.groupBy(t.occurrences, (r) => r.locator.mode);
    for (const refs of modes.values()) {
      const seasons = Map.groupBy(refs, (r) => r.locator.groupId);
      sizes.push([refs.length, seasons.size]);
      for (const rows of seasons.values()) buckets.push(rows.length);
    }
    for (const { locator: l, order: o } of t.occurrences) {
      const meta = encounterMetadata[l.mode + ':' + l.groupId][l.encounterId];
      assert(meta.label && meta.waveCountsBySlot[l.battleSlot][o.stage] > o.wave);
    }
  }
  const [a, b] = index.endgameTargets;
  const calls = {};
  const expand = createEndgameSearchExpander((id) => {
    calls[id] = (calls[id] ?? 0) + 1;
    const shard = read(base + 'endgame-occurrences/' + id);
    if (id === a.id && calls[id] === 1) shard.locale = 'wrong';
    return shard;
  }, locale);
  const logs = [],
    original = console.error;
  try {
    console.error = (message) => logs.push(message);
    const [first, concurrent] = await Promise.all([expand([a, b]), expand([b])]);
    assert(first.unavailable && !concurrent.unavailable);
    assert.deepEqual(first.results, concurrent.results);
    const retry = await expand([a, b, a]);
    assert(!retry.unavailable);
    assert.equal(
      Object.values(retry.results)
        .flat()
        .flatMap((s) => s.enemies).length,
      a.occurrences.length + b.occurrences.length
    );
    assert.deepEqual(calls, { [a.id]: 2, [b.id]: 1 });
    let missingCalls = 0;
    const partial = createEndgameSearchExpander((id) => {
      missingCalls++;
      const x = read(base + 'endgame-occurrences/' + id);
      delete x.occurrences[endgameOccurrenceLocatorKey(a.occurrences[0].locator)];
      return x;
    }, locale);
    assert((await partial([a])).unavailable);
    assert((await partial([a])).unavailable);
    assert.equal(missingCalls, 1);
    results[locale] = {
      schedule,
      templateModes: sizes.length,
      over100: sizes.filter((x) => x[0] > 100).length,
      maxPeriods: Math.max(...sizes.map((x) => x[1])),
      templatePeriods: buckets.length,
      maxRowsPerPeriod: Math.max(...buckets),
      calls,
      missingCalls,
      logs
    };
  } finally {
    console.error = original;
  }
}
writeFileSync(
  new URL('../evidence/consumer.json', import.meta.url),
  await format(JSON.stringify(results), { parser: 'json', printWidth: 100 })
);
