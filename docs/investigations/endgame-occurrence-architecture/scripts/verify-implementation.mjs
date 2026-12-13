// Independent consumer-side reconciliation. Only reads the actual static site.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { unflatten } = createRequire(require.resolve('@sveltejs/kit/package.json'))('devalue');
const json = (p) => JSON.parse(readFileSync('build/' + p));
const cardView = (c) => {
  const card = { ...c };
  delete card.identity;
  delete card.enemyHref;
  delete card.summonTargets;
  return card;
};
for (const locale of ['zh-CN', 'en']) {
  const prefix = locale === 'en' ? 'en/' : '';
  const page = (path) => unflatten(json(prefix + path + '/__data.json').nodes.at(-1).data);
  const pub = 'generated/' + locale + '/';
  const dir = pub + 'enemy-occurrences/';
  const ids = readdirSync('build/' + dir).sort();
  const expected = new Map();
  const { encounterMetadata } = page('endgame');
  const groups = new Map();
  const index = json(pub + 'search.json');
  for (const { id, occurrences } of index.endgameTargets) {
    const search = json(pub + 'endgame-occurrences/' + id);
    for (const { locator: l, order: o } of occurrences) {
      const season = l.mode + ':' + l.groupId;
      if (!groups.has(season))
        groups.set(season, page('endgame/' + l.mode + '/' + l.groupId).group);
      const group = groups.get(season);
      const encounter = group.encounters[o.encounter];
      assert.equal(encounter.id, l.encounterId);
      const battle = encounter.battles[o.battle];
      assert.equal(battle.slot, l.battleSlot);
      const stage = battle.stages[o.stage];
      assert.equal(stage.key, l.stageId + '-' + o.stage);
      const wave = stage.waves[o.wave];
      assert.equal(
        wave.key,
        l.wave.kind === 'fixed' ? 'fixed-' + l.wave.number : 'spawn-' + l.wave.infiniteWaveId
      );
      const host = wave.enemies[o.card];
      assert.equal(host.monsterId, l.monsterId);
      const key = JSON.stringify([
        l.mode,
        l.groupId,
        l.encounterId,
        l.battleSlot,
        l.stageId,
        l.wave.kind,
        l.wave.number ?? l.wave.infiniteWaveId,
        l.monsterId
      ]);
      assert.deepEqual(cardView(host), cardView(search.occurrences[key].occurrence));
      const put = (kind, card, level, extra = {}) => {
        const k = JSON.stringify([l, kind, card.monsterId]);
        assert(!expected.has(k), k);
        expected.set(k, {
          locator: l,
          order: o,
          kind,
          level,
          occurrence: cardView(card),
          ...extra
        });
      };
      put('direct', host, stage.level);
      host.summonTargets?.forEach(({ level, enemy }, targetOrder) =>
        put('summoned', enemy, level, {
          targetOrder,
          host: {
            monsterId: host.monsterId,
            monsterTemplateId: host.monsterTemplateId,
            name: host.name
          }
        })
      );
    }
  }
  const total = expected.size;
  const hits = [];
  const templates = index.documents
    .filter((d) => d.target.kind === 'enemy')
    .map((d) => d.target.id);
  for (const id of templates) {
    const detail = page('enemies/' + id).detail;
    if (!detail.occurrenceMonsterIds.length) continue;
    hits.push(id);
    const shard = json(dir + id);
    assert.equal(shard.revision, detail.occurrenceRevision);
    assert.deepEqual(Object.keys(shard.variants), detail.occurrenceMonsterIds);
    for (const [variant, rows] of Object.entries(shard.variants)) {
      assert(detail.monsters.some((m) => m.monsterId === variant));
      for (const row of rows) {
        const { locator: l, kind, occurrence } = row;
        const season = l.mode + ':' + l.groupId;
        const k = JSON.stringify([l, kind, +variant]);
        assert.equal(String(occurrence.monsterTemplateId), id);
        assert.deepEqual({ ...row, occurrence: cardView(occurrence) }, expected.get(k), k);
        assert.deepEqual(
          shard.encounters[season][l.encounterId],
          encounterMetadata[season][l.encounterId]
        );
        const period = { ...groups.get(season).period };
        delete period.status;
        assert.deepEqual(shard.periods[season], period);
        expected.delete(k);
      }
    }
  }
  assert.deepEqual(ids, hits.sort());
  assert.equal(expected.size, 0);
  console.log({
    locale,
    templates: templates.length,
    groups: groups.size,
    shards: ids.length,
    total
  });
}
