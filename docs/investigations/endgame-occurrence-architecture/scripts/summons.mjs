// From repo root: node --import tsx docs/investigations/endgame-occurrence-architecture/scripts/summons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { format } from 'prettier';
import assert from 'node:assert/strict';
import {
  occurrenceIdentity,
  presentedStageWaves
} from '../../../../src/lib/domain/endgame-view.ts';

const load = (path) => JSON.parse(readFileSync(path, 'utf8'));
const save = (file, data) =>
  writeFileSync(new URL('../evidence/' + file, import.meta.url), data + '\n');
const manifest = load('src/lib/generated/manifest.json');
const latest = load('data/audit/latest.json');
assert.equal(latest.dataRevision, manifest.dataRevision);
const audit = latest.endgameAudit.summons;
const modes = ['moc', 'pf', 'as', 'aa'];
const set = (a, key) => new Set(a.map(key));
const by = (a, key) => Object.groupBy(a, key);
const count = (a, key) => a.filter(key).length;
const stringify = JSON.stringify;
const ids = (e) => e.monsterId;
const templates = (e) => e.monsterTemplateId;
const faces = (e) => [ids(e), templates(e), e.voracityLevel, e.hp, e.speed, e.toughness];
// Match detailOccurrenceIdentity. Also verify no differing hidden contexts collapse.
const identify = (e) =>
  e.summonTargets?.length
    ? stringify([occurrenceIdentity(e), e.summonTargets.map(faces)])
    : occurrenceIdentity(e);
const key = (r) => r.at + '/' + ids(r.owner) + '/' + ids(r.t);
const reasons = (t) => [t.hp, t.speed, t.toughness.display].map((x) => x.reason).filter(Boolean);
const runtime = (t) =>
  reasons(t).some((s) => ['runtime-inheritance', 'dynamic-summon-task'].includes(s));
const readings = (t) =>
  stringify([
    t.hp.factors?.baseEncounterMaxHpPerBar ?? t.hp.status,
    t.hp.phases?.map((p) => p.maxHp),
    t.speed.configuredValue,
    t.toughness.display.perBar,
    t.toughness.barCount
  ]);
function collect(locale) {
  const direct = [],
    cards = [],
    placements = [],
    hosts = [],
    rawHosts = [];
  for (const mode of modes) {
    const data = load('src/lib/generated/views/' + locale + '/endgame/' + mode + '.json');
    for (const g of data.groups)
      for (const e of g.encounters)
        for (const b of e.battles)
          for (const s of b.stages) {
            const waves = presentedStageWaves(s, identify);
            for (const [i, w] of s.waveModel.waves.entries()) {
              const at = [mode, g.groupId, e.id, b.slot, s.stageId, w.wave ?? w.waveId].join('/');
              const raw = w.enemies ?? w.monsterGroups.flatMap((x) => x.orderedEnemies);
              const seen = new Map();
              const add = (owner, rows, owners) => {
                if (!owner.summonTargets?.length) return;
                owners.push(owner);
                assert.equal(owner.summonTargets.length, set(owner.summonTargets, ids).size);
                for (const t of owner.summonTargets) {
                  assert.equal(t.context.level, s.level);
                  assert(!t.summonTargets);
                  assert(owner.mechanics.summons.includes(t.monsterId));
                  rows.push({ mode, at, owner, t, sameWave: raw.some((x) => ids(x) === ids(t)) });
                }
              };
              for (const owner of raw) {
                direct.push({ mode, owner });
                add(owner, placements, rawHosts);
                if (owner.summonTargets) {
                  const k = identify(owner);
                  if (seen.has(k)) assert.deepEqual(seen.get(k), owner.summonTargets);
                  seen.set(k, owner.summonTargets);
                }
              }
              for (const x of waves[i]) add(x.occurrence, cards, hosts);
            }
          }
  }
  return { direct, cards, placements, hosts, rawHosts };
}
const { direct, cards, placements, hosts, rawHosts } = collect('zh-CN');
const english = collect('en');
const structural = (r) => [key(r), templates(r.owner), faces(r.t), r.t.context];
for (const [rows, en] of [
  [cards, english.cards],
  [placements, english.placements]
])
  assert.deepEqual(rows.map(structural), en.map(structural));
function summarize(rows) {
  const targets = rows.map((r) => r.t);
  return {
    relations: rows.length,
    shared: count(targets, (t) => t.hp.status === 'shared'),
    configured: count(targets, (t) => t.hp.status === 'configured'),
    hpUnknown: count(targets, (t) => t.hp.status === 'unresolved'),
    speedUnknown: count(targets, (t) => !!t.speed.reason),
    toughnessUnknown: count(targets, (t) => !!t.toughness.display.reason),
    anyUnknown: count(targets, (t) => reasons(t).length),
    runtime: count(targets, runtime),
    sharedUncertain: count(targets, (t) => reasons(t).includes('unresolved-shared-membership')),
    self: count(rows, (r) => ids(r.owner) === ids(r.t)),
    sameWave: count(rows, (r) => r.sameWave),
    sameWaveOther: count(rows, (r) => r.sameWave && ids(r.owner) !== ids(r.t)),
    unknownReasons: Object.fromEntries(
      Object.entries(
        by(
          targets.flatMap((t) => [...new Set(reasons(t))]),
          (x) => x
        )
      ).map(([k, v]) => [k, v.length])
    )
  };
}
const result = { revision: manifest.dataRevision, byMode: {} };
const examples = [];
for (const mode of [...modes, 'all']) {
  const filter = (r) => mode === 'all' || r.mode === mode;
  const raw = placements.filter(filter),
    shown = cards.filter(filter),
    presets = direct.filter(filter).map((x) => x.owner);
  const owners = raw.map((x) => x.owner),
    targets = raw.map((x) => x.t);
  const overlap = (select) => {
    const d = set(presets, select),
      s = set(targets, select);
    return {
      direct: d.size,
      host: set(owners, select).size,
      target: s.size,
      both: d.intersection(s).size,
      added: s.difference(d).size,
      union: d.union(s).size
    };
  };
  const grouped = Object.values(by(shown, (r) => r.at + '/' + ids(r.t))).filter(
    (g) => set(g, (r) => ids(r.owner)).size > 1
  );
  const varying = Object.values(by(shown, (r) => ids(r.t))).filter((g) =>
    g.some((x) => g.some((y) => ids(x.owner) !== ids(y.owner) && readings(x.t) !== readings(y.t)))
  );
  const both = shown.find((r) => r.sameWave && ids(r.owner) !== ids(r.t));
  const samples = [...(both ? [both] : []), ...(grouped[0] ?? [])];
  for (const g of varying) {
    const alt = g.find(
      (r) => ids(r.owner) !== ids(g[0].owner) && readings(r.t) !== readings(g[0].t)
    );
    if (alt) {
      samples.push(g[0], alt);
      break;
    }
  }
  if (mode !== 'all')
    examples.push(...samples.map((r) => [key(r), r.owner.name, r.t.name, readings(r.t)]));
  const evidence = audit.relationEvidence.filter(filter);
  const out = (result.byMode[mode] = {
    presetCount: presets.length,
    declared: count(presets, (x) => x.mechanics.summons.length),
    repeatedDeclared: count(
      presets,
      (x) => x.mechanics.summons.length !== new Set(x.mechanics.summons).size
    ),
    rawHosts: count(presets, (x) => x.summonTargets?.length),
    hostCards: set(shown, (r) => r.at + '/' + ids(r.owner)).size,
    template: overlap(templates),
    monster: overlap(ids),
    pairs: set(raw, (r) => ids(r.owner) + '/' + ids(r.t)).size,
    placements: summarize(raw),
    cards: summarize(shown),
    duplicateCardKeys: shown.length - set(shown, key).size,
    multiHostWaveTargets: grouped.length,
    varyingMultiHostTargets: varying.length,
    multipleStages: count(
      Object.values(by(shown, (r) => ids(r.t))),
      (g) => set(g, (r) => r.at.split('/')[4]).size > 1
    ),
    possibleShared: count(evidence, (r) =>
      r.sharedGroups.some((x) => x.possible.includes(r.targetId))
    ),
    taskOnlyPairs: audit.byMode[mode]?.taskOnlyVariantPairs
  });
  if (mode !== 'all') {
    const a = audit.byMode[mode];
    assert.deepEqual(
      [
        out.presetCount,
        out.declared,
        out.rawHosts,
        out.pairs,
        out.placements.relations,
        out.placements.shared,
        out.placements.configured,
        out.placements.hpUnknown,
        out.placements.speedUnknown,
        out.placements.toughnessUnknown,
        out.placements.runtime
      ],
      [
        a.presets,
        a.declaredSummoners,
        a.summoners,
        a.variantPairs,
        a.candidates,
        a.shared,
        a.configured,
        a.unresolved,
        a.unresolvedSpeed,
        a.unresolvedStance,
        a.affectedRelations['runtime-dependent'] ?? 0
      ]
    );
  }
}
assert.equal(hosts.length, result.byMode.all.hostCards);
assert.equal(rawHosts.length, result.byMode.all.rawHosts);
const directTemplates = set(direct, (r) => templates(r.owner)),
  targetTemplates = set(cards, (r) => templates(r.t));
result.addedTemplates = [...targetTemplates.difference(directTemplates)].sort((a, b) => a - b);
for (const locale of ['zh-CN', 'en']) {
  for (const [id, rows] of Object.entries(by(cards, (r) => templates(r.t)))) {
    const detail = load('src/lib/generated/views/' + locale + '/details/enemies/' + id + '.json');
    assert.equal(detail.template.monsterTemplateId, id);
    const variants = set(detail.monsters, (m) => Number(m.monsterId));
    assert(set(rows, (r) => ids(r.t)).isSubsetOf(variants));
  }
  const s = load('build/generated/' + locale + '/search.json');
  const source = set(
    s.documents.filter((x) => x.target.kind === 'enemy'),
    (x) => Number(x.target.id)
  );
  assert(targetTemplates.isSubsetOf(source));
  assert.deepEqual(
    set(s.endgameTargets, (x) => Number(x.id)),
    directTemplates
  );
  for (const { id } of s.endgameTargets) {
    const shard = load('build/generated/' + locale + '/endgame-occurrences/' + id);
    for (const item of Object.values(shard.occurrences))
      assert(!('summonTargets' in item.occurrence));
  }
}
result.examples = examples;
const extra = cards.filter((r) => !directTemplates.has(templates(r.t)));
result.addedCards = summarize(extra);
result.addedWithNoNumericHp = [...bySafeUnknown(extra)];
function bySafeUnknown(rows) {
  return set(rows, (r) => templates(r.t)).difference(
    set(
      rows.filter((r) => r.t.hp.status === 'configured'),
      (r) => templates(r.t)
    )
  );
}
save(
  'summons.json',
  (await format(stringify(result), { parser: 'json', printWidth: 100 })).trimEnd()
);
const lines = [
  'mode/group/encounter/slot/stage/wave\thostTemplate\thost\thostName\ttargetTemplate\ttarget\ttargetName\tlevel\telite\thp\tspeed\ttoughness\tbars\tsameWave'
];
for (const { at, owner, t, sameWave } of cards)
  lines.push(
    [
      at,
      templates(owner),
      ids(owner),
      owner.name,
      templates(t),
      ids(t),
      t.name,
      t.context.level,
      t.context.eliteCandidates.map((x) => x.id).join(','),
      t.hp.factors?.baseEncounterMaxHpPerBar ?? t.hp.reason ?? t.hp.status,
      t.speed.configuredValue ?? t.speed.reason,
      t.toughness.display.perBar ?? t.toughness.display.reason,
      t.toughness.barCount,
      sameWave
    ].join('\t')
  );
save('summons-cards.tsv', lines.join('\n'));
console.log(result.byMode.all);
