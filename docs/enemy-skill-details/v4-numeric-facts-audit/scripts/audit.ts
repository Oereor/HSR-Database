import { resolveHistoricalSkillValue } from './legacy-skill-value.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  writeSync
} from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { buildEnemySkillDetails } from '../../../../scripts/data/enemy-skill-details.js';
import {
  effectiveSkillParams,
  normalizedActionShift
} from '../../../../scripts/data/enemy-skill-params.js';
import {
  abilityTaskTree,
  targetAlias,
  visitTasks
} from '../../../../scripts/data/enemy-skill-tasks.js';
import type { EnemySkillEnergyAudit } from '../../../../scripts/data/enemy-skill-energy.js';
import {
  buildEnemySkillFacts,
  groupEnemySkillFacts
} from '../../../../src/lib/domain/enemy-skill-facts.js';
import type { EnemySkillDetail } from '../../../../src/lib/domain/types.js';
import {
  bump,
  counts,
  decimal,
  object,
  rows,
  str,
  type,
  type Raw
} from '../../hit-energy-investigation/source.js';
import { abilityFiles, trace, triggerParams } from '../../hit-energy-investigation/traversal.js';
import { evaluateStaticExpression } from './expression.js';
import { categories, classification, expressionShape, loadSource } from './source-inventory.js';

const repo = resolve(import.meta.dirname, '../../../..');
const output = join(import.meta.dirname, '../statistics');
const evidence = join(import.meta.dirname, '../evidence');
const scratch = join(repo, 'data/audit/enemy-v4');
const upstream = resolve(process.env.HSR_DATA_ROOT ?? join(repo, '../TurnBasedGameData'));
const git = (directory: string, ...args: string[]) =>
  execFileSync('git', ['--no-optional-locks', '-C', directory, ...args], {
    encoding: 'utf8'
  }).trim();
const json = (file: string): Raw => JSON.parse(readFileSync(file, 'utf8'));
const write = (directory: string, name: string, data: unknown) =>
  writeFileSync(join(directory, name + '.json'), JSON.stringify(data, null, 2) + '\n');
const tsv = (values: unknown[]) =>
  values
    .map((value) =>
      (value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value))
        .replaceAll('\t', ' ')
        .replace(/[\r\n]+/g, ' ')
    )
    .join('\t') + '\n';
const bindingKey = (template: unknown, monster: unknown, skill: unknown) =>
  [template, monster, skill].map(String).join(':');
const lock = json(join(repo, 'upstream.lock.json'));
const manifest = json(join(repo, 'src/lib/generated/manifest.json'));
const upstreamCommit = git(upstream, 'rev-parse', 'HEAD');
assert.equal(upstreamCommit, lock.turnBasedGameData.commit);
assert.equal(upstreamCommit, manifest.sourceCommit);
assert.equal(git(upstream, 'status', '--porcelain'), '');
for (const directory of [output, evidence, scratch]) mkdirSync(directory, { recursive: true });

const source = loadSource(upstream);
console.log(
  'Source files',
  source.tasks.files,
  'read errors',
  Object.keys(source.tasks.errors).length
);
const { tables, characters, index } = source;
for (const name of [
  'MonsterConfig',
  'MonsterTemplateConfig',
  'MonsterSkillConfig',
  'MonsterStatusConfig',
  'StageConfig'
])
  assert(Array.isArray(tables[name]), 'Missing table ' + name);
const diagnostics = {
  damage: new Map<string, Set<string>>(),
  chance: new Map<string, Set<string>>()
};
const energy = new Map<string, EnemySkillEnergyAudit>();
function diagnostic(kind: keyof typeof diagnostics, m: string, s: string, reason: string) {
  const key = m + ':' + s;
  const reasons = diagnostics[kind].get(key) ?? new Set<string>();
  reasons.add(reason);
  diagnostics[kind].set(key, reasons);
}
const production = await buildEnemySkillDetails(
  upstream,
  tables,
  (m, s, reason) => diagnostic('damage', m, s, reason),
  (m, s, reason) => diagnostic('chance', m, s, reason),
  (m, s, audit) => energy.set(m + ':' + s, audit)
);
console.log('Production details', production.size, 'Monster IDs');

const visible = new Map<
  string,
  Map<string, { detail?: EnemySkillDetail; name: string; enemy: string }>
>();
const activeSkillKeys = new Set<string>();
const localeStats: Record<string, Raw> = {};
const kindByCategory = {
  'direct-damage': 'damage',
  'hit-energy': 'hitEnergy',
  'base-chance': 'applications',
  'independent-energy': 'energyChanges',
  'action-shift': 'actionShifts'
} as const;
const supportedStats = () => ({ bindings: 0, withDetail: 0, categories: counts() });
const concrete = supportedStats();
const page = supportedStats();

function supported(detail: Record<string, unknown> | undefined) {
  return Object.entries(kindByCategory).flatMap(([category, key]) =>
    detail?.[key] ? [category] : []
  );
}
function tally(
  stats: ReturnType<typeof supportedStats>,
  detail: Record<string, unknown> | undefined
) {
  stats.bindings++;
  const categories = supported(detail);
  if (categories.length) stats.withDetail++;
  for (const category of categories) bump(stats.categories, category);
}

for (const locale of ['zh-CN', 'en']) {
  const root = join(repo, 'src/lib/generated/views', locale, 'details/enemies');
  const publicBindings = new Map<
    string,
    { detail?: EnemySkillDetail; name: string; enemy: string }
  >();
  const stats = {
    ...supportedStats(),
    facts: counts(),
    flowGroups: counts(),
    detailWithoutFacts: 0,
    visibleSkills: new Set<string>()
  };
  for (const file of readdirSync(root)
    .sort()
    .filter((file) => file.endsWith('.json'))) {
    const entity = json(join(root, file));
    const definitions = new Map<string, Raw>(
      rows(entity.skillDefinitions).map((row) => [row.id, row])
    );
    for (const monster of rows(entity.monsters)) {
      const phaseIds = new Set(rows(monster.skillPhases).flatMap((phase) => phase.skillIds));
      for (const skill of rows(monster.skills)) {
        if (!phaseIds.has(skill.id)) continue;
        const key = bindingKey(entity.template.monsterTemplateId, monster.monsterId, skill.id);
        assert(!publicBindings.has(key), key);
        publicBindings.set(key, {
          detail: skill.detail,
          name: definitions.get(skill.id)?.name ?? '',
          enemy: entity.template.name ?? ''
        });
        if (definitions.get(skill.id)?.kind === 'skill') activeSkillKeys.add(key);
        const detail = skill.detail as EnemySkillDetail | undefined;
        const facts = buildEnemySkillFacts(detail);
        const groups = groupEnemySkillFacts(facts);
        stats.visibleSkills.add(skill.id);
        tally(stats, skill.detail);
        if (skill.detail && !facts.length) stats.detailWithoutFacts++;
        for (const fact of facts) bump(stats.facts, fact.kind);
        for (const group of groups) bump(stats.flowGroups, group.kind);
      }
    }
  }
  visible.set(locale, publicBindings);
  localeStats[locale] = { ...stats, visibleSkills: stats.visibleSkills.size };
}
const pageKeys = new Set([...visible.values()].flatMap((items) => [...items.keys()]));
const seenKeys = new Set<string>();
const zh = visible.get('zh-CN')!;
const en = visible.get('en')!;
const normalized = (detail?: EnemySkillDetail) =>
  detail && {
    ...detail,
    ...(detail.applications && {
      applications: detail.applications.map(({ name, ...row }) => ({
        ...row,
        hasName: name !== undefined
      }))
    })
  };
const localeMismatches = [...pageKeys].filter(
  (key) =>
    !zh.has(key) ||
    !en.has(key) ||
    !isDeepStrictEqual(normalized(zh.get(key)?.detail), normalized(en.get(key)?.detail))
);
assert.equal(localeMismatches.length, 0, 'V3 locale details differ');

const skillRows = new Map(
  tables.MonsterSkillConfig.map((row, i) => [
    String(row.SkillID),
    { row, pointer: 'ExcelOutput/MonsterSkillConfig.json#/' + i }
  ])
);
const uniqueSkills = new Set(
  (tables.MonsterSkillUniqueConfig ?? []).map((row) => String(row.SkillID))
);
const templates = new Map(
  tables.MonsterTemplateConfig.map((row) => [String(row.MonsterTemplateID), row])
);
const stages = new Map<string, Set<string>>();
for (const stage of tables.StageConfig)
  for (const wave of rows(stage.MonsterList))
    for (const [slot, id] of Object.entries(wave)) {
      if (!/^Monster\d+$/.test(slot)) continue;
      const found = stages.get(String(id)) ?? new Set<string>();
      found.add(str(stage.StageType) || '(absent)');
      stages.set(String(id), found);
    }

const unresolved = {
  all: counts(),
  page: counts(),
  productionDamage: counts(),
  productionChance: counts(),
  productionEnergy: counts(),
  productionEnergyChanges: counts(),
  operand: counts()
};
const effectiveTypes = {
  calls: counts(),
  pageCalls: counts(),
  sources: new Map<string, Set<string>>(),
  contexts: counts()
};
const effectiveExpression = {
  shapes: counts(),
  outcomes: counts(),
  byField: counts(),
  byCategory: counts(),
  pageOutcomes: counts(),
  newBindings: new Set<string>(),
  newPageBindings: new Set<string>()
};
const baselineComparison = {
  missingProductionDetail: 0,
  mismatchedCategory: 0,
  mismatchedValues: 0
};
const coverage = new Map<
  string,
  {
    applies: Set<string>;
    onPage: Set<string>;
    published: Set<string>;
    statuses: Map<string, Set<string>>;
    operands: number;
    staticOperands: number;
  }
>();
const pageUniverse = {
  rawActiveWithEntryDamage: 0,
  activeOrdinaryHit: 0,
  activeOrdinaryHitPublished: 0,
  activeWithEntryDamagePublished: 0
};
const actionGate = {
  lexicalBindings: 0,
  lexicalPageBindings: 0,
  conditionalOnly: 0,
  multiple: 0,
  multiplePage: 0,
  multipleCandidates: 0,
  multiplePageCandidates: 0,
  values: [] as unknown[]
};
const actionTargetSources = counts();
const evidenceRows = new Map<string, string>();
const exampleSkills = new Set([
  '200401001',
  '200401002',
  '200401004',
  '300305101',
  '300305105',
  '401401207',
  '401401208',
  '401401210',
  '401301004',
  '406401204',
  '406401207',
  '406401210',
  '406401211',
  '300201001',
  '300201002',
  '300301301',
  '100205001',
  '203401003',
  '203401503',
  '300301005',
  '300301105',
  '100204001',
  '100402003',
  '403501007'
]);
const bindingOut = [
  tsv([
    'binding',
    'mode',
    'page',
    'trigger',
    'character',
    'entries',
    'published',
    'observed',
    'issue_codes'
  ])
];
const tasksFile = openSync(join(scratch, 'effective-tasks.tsv'), 'w');
writeSync(
  tasksFile,
  tsv([
    'binding',
    'visibility',
    'character',
    'ability',
    'file',
    'pointer',
    'task',
    'flags',
    'chain',
    'target',
    'fields',
    'operands'
  ])
);
const evidenceHeader = tsv([
  'evidence_id',
  'binding',
  'enemy_zh',
  'skill_zh',
  'skill_row',
  'trigger',
  'character',
  'ability',
  'file',
  'pointer',
  'task',
  'flags',
  'chain',
  'target',
  'fields',
  'base_params',
  'effective_params',
  'overridden_positions',
  'operands',
  'grade',
  'publication'
]);
const compactCodes = (items: Iterable<string>) =>
  [...new Set([...items].map((item) => item.split(':')[0]))].sort();
const narrowActionTarget = new Set([
  'Caster',
  'AbilityTargetEntity',
  'AllEnemy',
  'AllLightTeam',
  'AllTeammate',
  'AbilityTargetAdjoinEntity'
]);
const visitedDefinitions = new Set<string>();

function coverageFor(category: string) {
  let bucket = coverage.get(category);
  if (!bucket) {
    bucket = {
      applies: new Set(),
      onPage: new Set(),
      published: new Set(),
      statuses: new Map(),
      operands: 0,
      staticOperands: 0
    };
    coverage.set(category, bucket);
  }
  return bucket;
}

function addEvidenceStatus(
  category: string,
  key: string,
  onPage: boolean,
  status: string,
  operandCount: number,
  staticCount: number
) {
  const bucket = coverageFor(category);
  bucket.applies.add(key);
  bucket.operands += operandCount;
  bucket.staticOperands += staticCount;
  if (onPage) {
    bucket.onPage.add(key);
    const members = bucket.statuses.get(status) ?? new Set<string>();
    members.add(key);
    bucket.statuses.set(status, members);
  }
}

for (const monster of tables.MonsterConfig) {
  const template = templates.get(String(monster.MonsterTemplateID));
  const characterFile = str(template?.JsonConfig);
  const character = characters.get(characterFile);
  const mode = classification(characterFile);
  const skillIds = [...new Set<unknown>(monster.SkillList ?? [])].map(String);
  const params = triggerParams(
    skillIds.flatMap((id) => skillRows.get(id)?.row ?? []),
    monster
  );
  const floats = character?.DynamicValues?.Floats ?? {};
  const rowChanges: string[] = [];
  const matchingAbilities = new Map<string, Raw>();
  if (character) {
    const names = new Set([
      ...rows(character.SkillList).map((row) => row.EntryAbility),
      ...rows(character.SkillAbilityList).flatMap((row) => row.AbilityList ?? [])
    ]);
    for (const file of abilityFiles(characterFile)) {
      const refs = index.byFile.get(file) ?? [];
      if (refs.some((ref) => names.has(ref.name)))
        for (const ref of refs)
          if (!matchingAbilities.has(ref.name)) matchingAbilities.set(ref.name, ref.row);
    }
  }
  for (const skillId of skillIds) {
    const key = bindingKey(monster.MonsterTemplateID, monster.MonsterID, skillId);
    const id = String(monster.MonsterID) + ':' + skillId;
    assert(!seenKeys.has(key), key);
    seenKeys.add(key);
    const onPage = pageKeys.has(key);
    const localized = zh.get(key);
    const info = skillRows.get(skillId);
    const skill = info?.row;
    const trigger = str(skill?.SkillTriggerKey);
    const detail = production.get(String(monster.MonsterID))?.get(skillId);
    const published = supported(detail);
    tally(concrete, detail);
    if (onPage) {
      tally(page, localized?.detail);
      if (localized?.detail && !detail) baselineComparison.missingProductionDetail++;
      if (!isDeepStrictEqual(published, supported(localized?.detail)))
        baselineComparison.mismatchedCategory++;
      if (localized?.detail) {
        const { applications, ...retained } = localized.detail;
        const projected = {
          ...retained,
          ...(applications
            ? {
                applications: applications.map((application) => {
                  const value = { ...application };
                  delete value.name;
                  return value;
                })
              }
            : {})
        };
        if (!isDeepStrictEqual(projected, detail)) baselineComparison.mismatchedValues++;
      }
    }
    for (const category of published) if (onPage) coverageFor(category).published.add(key);

    const observed = new Set<string>();
    const issue = !template
      ? 'missing-template'
      : !info
        ? uniqueSkills.has(skillId)
          ? 'unique-table-only'
          : 'missing-skill-row'
        : !characterFile
          ? 'missing-character-path'
          : !character
            ? 'missing-character-file'
            : !trigger
              ? 'missing-trigger'
              : undefined;
    const energyAudit = energy.get(id);
    if (onPage) {
      for (const reason of diagnostics.damage.get(id) ?? [])
        bump(unresolved.productionDamage, reason);
      for (const reason of diagnostics.chance.get(id) ?? [])
        bump(unresolved.productionChance, reason);
      for (const reason of energyAudit?.hitReasons ?? []) bump(unresolved.productionEnergy, reason);
      for (const reason of energyAudit?.changeReasons ?? [])
        bump(unresolved.productionEnergyChanges, reason);
    }
    if (energyAudit?.ordinaryHit) {
      addEvidenceStatus('hit-energy', key, onPage, 'partial', 0, 0);
      observed.add('hit-energy');
    }
    const seenOperands = new Set<string>();
    const seenCalls = new Set<string>();
    let entryDamage = false;
    const active = activeSkillKeys.has(key);
    if (onPage && active && energyAudit?.ordinaryHit) {
      pageUniverse.activeOrdinaryHit++;
      if (detail?.hitEnergy) pageUniverse.activeOrdinaryHitPublished++;
    }
    const traced = issue
      ? undefined
      : trace(characterFile, character!, monster, trigger, params, index, (event) => {
          const { row, ref, file, pointer, ability, flags, chain, target } = event;
          const kind =
            type(row) ||
            (row === ref.row &&
            /\/(Modifiers|ModifierMap|GlobalModifiers)\//.test(pointer) &&
            !pointer.includes('/_CallbackList/')
              ? '@modifier'
              : '');
          const labels = categories(kind, row);
          const address = file + '#' + pointer;
          visitedDefinitions.add(ref.file + '#' + ref.pointer);
          const call = address + '|' + chain.join('|') + '|' + flags.join(',');
          if (seenCalls.has(call)) return;
          seenCalls.add(call);
          if (kind) {
            bump(effectiveTypes.calls, kind);
            if (onPage) bump(effectiveTypes.pageCalls, kind);
            const sources = effectiveTypes.sources.get(kind) ?? new Set<string>();
            sources.add(address);
            effectiveTypes.sources.set(kind, sources);
          }
          const indirect = flags.some((flag) =>
            /companion|callback|lifecycle|external|inserted|other-caster|timeline/.test(flag)
          );
          const graphCandidate = flags.some((flag) => /external|custom-event-candidate/.test(flag));
          if (labels.includes('direct-damage') && !indirect) entryDamage = true;
          const operandEntries: Array<[string, Raw]> = [];
          const readHash = (hash: number) => {
            const read = event.floats.find((table) => Object.hasOwn(table, String(hash)))?.[hash]
              ?.ReadInfo;
            if (!read) return { reason: 'unbound-hash-or-local-variable' };
            if (read.Type !== 'SkillParam')
              return { reason: 'read-info:' + String(read.Type ?? 'absent') };
            return params.get(read.TriggerKey)?.[read.Index] ?? { reason: 'missing-skill-param' };
          };
          function scanOperands(value: Raw, prefix = '') {
            if (Object.hasOwn(value, 'IsDynamic') || Object.hasOwn(value, 'PostfixExpr')) {
              const operand = address + prefix + '|' + chain.join('|') + '|' + flags.join(',');
              if (seenOperands.has(operand)) return;
              seenOperands.add(operand);
              const baseline = resolveHistoricalSkillValue(value, params, floats);
              const single = evaluateStaticExpression(value, readHash, 'single-hash');
              const multi =
                'value' in single
                  ? single
                  : evaluateStaticExpression(value, readHash, 'multi-hash');
              const outcome =
                baseline !== undefined
                  ? 'production-resolver'
                  : 'value' in single
                    ? 'single-hash'
                    : 'value' in multi
                      ? 'multi-hash'
                      : 'unresolved';
              const readReasons = (value.PostfixExpr?.DynamicHashes ?? []).map((hash: number) => {
                const result = readHash(hash);
                return typeof result === 'string' ? 'static-skill-param' : result.reason;
              });
              bump(effectiveExpression.shapes, expressionShape(value));
              bump(effectiveExpression.outcomes, outcome);
              bump(effectiveExpression.byField, (kind || prefix) + '|' + prefix + '|' + outcome);
              for (const label of labels)
                bump(effectiveExpression.byCategory, label + '|' + outcome);
              if (onPage) bump(effectiveExpression.pageOutcomes, outcome);
              if (outcome === 'single-hash' || outcome === 'multi-hash') {
                effectiveExpression.newBindings.add(key);
                if (onPage) effectiveExpression.newPageBindings.add(key);
              }
              if ('reason' in multi) bump(unresolved.operand, multi.reason);
              operandEntries.push([prefix, { baseline, outcome, ...multi, readReasons }]);
              return;
            }
            for (const [field, child] of Object.entries(value)) {
              if (
                /TaskList|^On|^_|Callback|^Predicate$|^DynamicValues$|^Modifiers$|^Target/.test(
                  field
                )
              )
                continue;
              if (Array.isArray(child)) {
                for (const [i, item] of child.entries())
                  if (object(item) && !item.$type)
                    scanOperands(item, prefix + '/' + field + '/' + i);
              } else if (
                object(child) &&
                (!child.$type || /AttackData|Property|DynamicValue/.test(type(child)))
              )
                scanOperands(child, prefix + '/' + field);
            }
          }
          // Each source operand belongs to its executable owner. Structural TaskList children arrive via trace.
          if (kind) scanOperands(row);
          if (!labels.length) return;
          const staticCount = operandEntries.filter(
            ([, value]) => value.value !== undefined
          ).length;
          const fields = Object.fromEntries(
            Object.entries(row).filter(
              ([field]) => !/TaskList|^On|^_|Callback|^DynamicValues$|^Modifiers$/.test(field)
            )
          );
          const operands = Object.fromEntries(operandEntries);
          const safeAction =
            kind === 'ModifyActionDelay' &&
            narrowActionTarget.has(target) &&
            typeof operands['/AddNormalizedValue']?.value === 'string' &&
            !flags.length &&
            operands['/AddNormalizedValue'].value !== '0' &&
            Object.keys(row).every((field) =>
              ['$type', 'AddNormalizedValue', 'TargetType'].includes(field)
            );
          const runtimeReader =
            /^SetDynamicValueBy(?:Property|ModifierValue|CharacterCount|Random)$/.test(kind);
          const opaqueRead = operandEntries.some(([, value]) =>
            value.readReasons.some(
              (reason: string) =>
                reason.startsWith('read-info:') || reason === 'unbound-hash-or-local-variable'
            )
          );
          let state = 'infrastructure-required';
          if (graphCandidate || opaqueRead) state = 'ambiguous';
          else if (runtimeReader) state = 'runtime-dependent';
          else if (safeAction) state = 'ready';
          else if (indirect || !operandEntries.length) state = 'partial';
          for (const label of labels) {
            observed.add(label);
            addEvidenceStatus(label, key, onPage, state, operandEntries.length, staticCount);
            for (const flag of flags) bump(effectiveTypes.contexts, label + '|' + flag);
          }
          if (kind === 'ModifyActionDelay' && onPage)
            bump(actionTargetSources, target || '(implicit)');
          rowChanges.push(
            tsv([
              key,
              onPage ? 'page' : '',
              characterFile,
              ability,
              file,
              pointer,
              kind,
              flags,
              chain,
              target,
              fields,
              operands
            ])
          );
          const evidenceId =
            exampleSkills.has(skillId) && onPage
              ? kind + ':' + skillId + ':' + (localized?.name ?? '') + ':' + address
              : kind + ':' + state;
          if (!evidenceRows.has(evidenceId) && onPage) {
            const base = (skill?.ParamList ?? []).map(decimal);
            const effective = skill ? effectiveSkillParams(skill, monster) : [];
            const override = effective.flatMap((value, i) => (value !== base[i] ? [i] : []));
            evidenceRows.set(
              evidenceId,
              tsv([
                evidenceId,
                key,
                localized?.enemy ?? '',
                localized?.name ?? '',
                info?.pointer,
                trigger,
                characterFile,
                ability,
                file,
                pointer,
                kind,
                flags,
                chain,
                target,
                fields,
                base,
                effective,
                override,
                operands,
                'Observed',
                state
              ])
            );
          }
        });
    if (onPage && active && entryDamage) {
      pageUniverse.rawActiveWithEntryDamage++;
      if (detail?.damage) pageUniverse.activeWithEntryDamagePublished++;
    }
    if (characterFile.startsWith('Config/ConfigCharacter/Monster/') && character && trigger) {
      const entry = rows(character.SkillList).find((row) => row.Name === trigger)?.EntryAbility;
      const names = new Set([
        entry,
        ...rows(character.SkillAbilityList)
          .filter((row) => row.Skill === trigger)
          .flatMap((row) => row.AbilityList ?? [])
      ]);
      const shifts = new Map<string, Set<string>>();
      let hasTask = false;
      let conditionalTask = false;
      for (const [name, row] of matchingAbilities) {
        if (!names.has(name)) continue;
        visitTasks(abilityTaskTree(row), (raw, conditional) => {
          if (type(raw) !== 'ModifyActionDelay') return;
          hasTask = true;
          conditionalTask ||= conditional;
          const value =
            !conditional && resolveHistoricalSkillValue(raw.AddNormalizedValue, params, floats);
          const shift = value ? normalizedActionShift(value) : undefined;
          if (!shift) return;
          const identity = shift.kind + ':' + shift.ratio;
          const targets = shifts.get(identity) ?? new Set<string>();
          targets.add(targetAlias(raw.TargetType) ?? '(implicit)');
          shifts.set(identity, targets);
        });
      }
      if (hasTask) {
        actionGate.lexicalBindings++;
        if (onPage) actionGate.lexicalPageBindings++;
        if (onPage && conditionalTask && !shifts.size) actionGate.conditionalOnly++;
        assert.equal(
          Boolean(detail?.actionShifts),
          shifts.size === 1,
          'action gate parity: ' + key
        );
        if (shifts.size > 1) {
          actionGate.multiple++;
          actionGate.multipleCandidates += shifts.size;
          if (onPage) {
            actionGate.multiplePage++;
            actionGate.multiplePageCandidates += shifts.size;
          }
          actionGate.values.push({
            key,
            onPage,
            shifts: [...shifts].map(([shift, targets]) => [shift, [...targets].sort()])
          });
        }
      }
    }
    const issueCodes = compactCodes(issue ? [issue] : (traced?.issues ?? []));
    for (const code of issueCodes) {
      bump(unresolved.all, code);
      if (onPage) bump(unresolved.page, code);
    }
    const stageKinds = [...(stages.get(String(monster.MonsterID)) ?? [])].sort();
    bindingOut.push(
      tsv([
        key,
        [mode, ...stageKinds].join(','),
        onPage ? 'page' : '',
        trigger,
        characterFile,
        traced?.entries.join(','),
        published.join(','),
        [...observed].sort().join(','),
        issueCodes.join(',')
      ])
    );
  }
  if (rowChanges.length) writeSync(tasksFile, rowChanges.join(''));
}
closeSync(tasksFile);
assert(
  [...pageKeys].every((key) => seenKeys.has(key)),
  'page binding missing from raw join'
);
assert.equal(baselineComparison.mismatchedCategory, 0);
assert.equal(baselineComparison.mismatchedValues, 0);

const entries = [...coverage].sort(([a], [b]) => a.localeCompare(b, 'en'));
const union = (sets: Set<string>[]) => new Set(sets.flatMap((set) => [...set]));
const matrix = Object.fromEntries(
  entries.map(([category, bucket]) => [
    category,
    {
      allObservedBindings: bucket.applies.size,
      observedPageBindings: bucket.onPage.size,
      supportedPageBindings: bucket.published.size,
      supportedAndObservedPageBindings: [...bucket.published].filter((key) =>
        bucket.onPage.has(key)
      ).length,
      readyWithoutPublishedPageBindings: [...(bucket.statuses.get('ready') ?? [])].filter(
        (key) => !bucket.published.has(key)
      ).length,
      sourceOperandVisits: bucket.operands,
      staticOperandVisits: bucket.staticOperands,
      pageCandidateStates: Object.fromEntries(
        [...bucket.statuses].map(([state, keys]) => [state, keys.size])
      )
    }
  ])
);
const latent = entries.filter(([category]) => !(category in kindByCategory));
const newPageBindings = union(latent.map(([, bucket]) => bucket.onPage));
const intersections = Object.fromEntries(
  entries.flatMap(([a, first], i) =>
    entries
      .slice(i + 1)
      .map(([b, second]) => [
        a + '|' + b,
        [...first.onPage].filter((key) => second.onPage.has(key)).length
      ])
  )
);
const metadata = {
  upstreamCommit,
  upstreamVersion: manifest.sourceVersion,
  schemaVersion: manifest.schemaVersion,
  dataRevision: manifest.dataRevision,
  rawSkillRows: skillRows.size,
  uniqueTableSkills: uniqueSkills.size
};
const definitions = counts();
for (const kind of ['ability', 'modifier', 'template', 'projectile'] as const)
  for (const refs of index[kind].values())
    for (const ref of refs)
      bump(
        definitions,
        [
          kind,
          classification(ref.file),
          visitedDefinitions.has(ref.file + '#' + ref.pointer) ? 'candidate-visited' : 'unvisited'
        ].join('|')
      );
write(output, 'baseline', {
  metadata,
  concrete,
  page,
  localeStats,
  localeMismatches,
  baselineComparison,
  pageUniverse,
  actionGate
});
write(output, 'task-inventory', {
  ...source.tasks,
  effectiveCalls: effectiveTypes.calls,
  effectivePageCalls: effectiveTypes.pageCalls,
  contexts: effectiveTypes.contexts,
  distinctEffectiveSources: Object.fromEntries(
    [...effectiveTypes.sources].map(([kind, addresses]) => [kind, addresses.size])
  ),
  actionTargetSources,
  definitions
});
write(output, 'expression-inventory', {
  raw: source.expressions,
  effective: {
    ...effectiveExpression,
    newBindings: effectiveExpression.newBindings.size,
    newPageBindings: effectiveExpression.newPageBindings.size
  }
});
write(output, 'modifier-inventory', source.modifiers);
write(output, 'coverage-matrix', {
  metadata,
  matrix,
  intersections,
  newCategoryObservationUnion: newPageBindings.size,
  newCategoryObservationWithoutPublishedDetail: [...newPageBindings].filter(
    (key) => !supported(zh.get(key)?.detail).length
  ).length
});
write(output, 'unresolved-reasons', unresolved);
writeFileSync(
  join(evidence, 'evidence-index.tsv'),
  evidenceHeader +
    [...evidenceRows]
      .sort(([a], [b]) => a.localeCompare(b, 'en'))
      .map(([, row]) => row)
      .join('')
);
writeFileSync(join(scratch, 'binding-index.tsv'), bindingOut.join(''));
console.log(
  'Bindings',
  concrete.bindings,
  'visible',
  page.bindings,
  'with details',
  page.withDetail
);
