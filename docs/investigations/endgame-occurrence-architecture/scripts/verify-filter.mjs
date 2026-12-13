// Run with node --import tsx. Reconstruct every node and wave from the published cards.
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { format } from 'prettier';
import { groupOccurrenceNodes } from '../../../../src/lib/domain/endgame-positions.ts';
import { matchesOccurrenceMode } from '../../../../src/lib/domain/endgame-mode-filters.ts';
import { ENDGAME_MODES } from '../../../../src/lib/domain/endgame-view.ts';
const require = createRequire(import.meta.url);
const { unflatten } = createRequire(require.resolve('@sveltejs/kit/package.json'))('devalue');
const json = (p) => JSON.parse(readFileSync('build/' + p));
const report = {};
for (const locale of ['zh-CN', 'en']) {
  const root = locale === 'en' ? 'en/' : '';
  const metadata = (route) =>
    unflatten(json(root + route + '/__data.json').nodes.at(-1).data).encounterMetadata;
  const info = metadata('search');
  assert.deepEqual(info, metadata('endgame'));
  const summary = {
    variants: 0,
    checks: 0,
    direct: 0,
    summoned: 0,
    variantNodes: 0,
    searchNodes: 0
  };
  const dir = 'generated/' + locale + '/enemy-occurrences/';
  const direct = [];
  function check(rows) {
    const seasons = new Map();
    for (const row of rows) {
      const { mode, groupId } = row.locator;
      const key = mode + ':' + groupId;
      if (!seasons.has(key))
        seasons.set(key, { mode, period: row.period, metadata: info[key], enemies: [] });
      seasons.get(key).enemies.push(row);
    }
    let total = 0;
    for (let mask = 0; mask < 16; mask++) {
      const selected = new Set(ENDGAME_MODES.filter((_, i) => mask & (1 << i)));
      const nodes = groupOccurrenceNodes(
        [...seasons.values()].filter((s) => matchesOccurrenceMode(selected, s.mode))
      );
      const pending = new Set(rows.filter((r) => !mask || selected.has(r.locator.mode)));
      const keys = new Set();
      for (const node of nodes) {
        assert(!keys.has(node.key));
        keys.add(node.key);
        const positions = new Set();
        for (const pos of node.positions) {
          assert(!positions.has(pos.key));
          positions.add(pos.key);
          const visit = (row, host) => {
            assert(pending.delete(row));
            const { mode, groupId, encounterId, battleSlot, stageId, wave } = row.locator;
            assert.equal(node.key, JSON.stringify([mode, groupId, encounterId, battleSlot]));
            assert.equal(
              pos.key,
              JSON.stringify([
                stageId,
                row.order.stage,
                wave.kind,
                wave.number ?? wave.infiniteWaveId
              ])
            );
            assert.equal(row.host?.monsterId, host);
            const slots = info[mode + ':' + groupId][encounterId].waveCountsBySlot;
            const counts = slots[battleSlot];
            const index = row.order.stage;
            const offset = mode === 'as' ? 0 : counts.slice(0, index).reduce((a, b) => a + b, 0);
            const count = mode === 'as' ? counts[index] : counts.reduce((a, b) => a + b, 0);
            assert.equal(pos.stage, mode === 'as' && counts.length > 1 ? index + 1 : undefined);
            assert.equal(pos.wave, count > 1 ? offset + row.order.wave + 1 : undefined);
            assert.equal(node.node, Object.keys(slots).length > 1 ? battleSlot : undefined);
          };
          for (const row of pos.directCards) visit(row);
          for (const group of pos.summonedGroups)
            for (const row of group.cards) visit(row, group.host.monsterId);
        }
      }
      assert.equal(pending.size, 0);
      if (!mask) total = nodes.length;
      summary.checks++;
    }
    return total;
  }
  for (const file of readdirSync('build/' + dir)) {
    const { variants, periods } = json(dir + file);
    for (const rows of Object.values(variants)) {
      for (const row of rows) {
        row.period = periods[row.locator.mode + ':' + row.locator.groupId];
        summary[row.kind]++;
        if (row.kind === 'direct') direct.push(row);
      }
      summary.variants++;
      summary.variantNodes += check(rows);
    }
  }
  summary.searchNodes = check(direct);
  report[locale] = summary;
}
assert.deepEqual(report.en, report['zh-CN']);
process.stdout.write(await format(JSON.stringify(report), { parser: 'json', printWidth: 100 }));
