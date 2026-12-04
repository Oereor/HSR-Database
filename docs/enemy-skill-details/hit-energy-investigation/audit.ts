import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRaw, readTable } from '../../../scripts/data/raw.js';
import { buildEnemyDomain } from '../../../scripts/data/domain/enemy.js';
import {
  projectEnemies,
  projectEnemyIdentityText
} from '../../../scripts/data/projection/enemy.js';
import { getLocaleProjectionPolicy } from '../../../scripts/data/projection/policy.js';
import { getLocaleConfig, getPublicLocales } from '../../../scripts/data/locale-registry.js';
import {
  createTextResolver,
  loadTextMap,
  runtimeTextSourceFromRef
} from '../../../scripts/data/localization.js';
import { gameTextToPlain, normalizeGameText } from '../../../src/lib/domain/game-text.js';
import { classifyEnemySkillSource } from '../../../scripts/data/enemy-skill-policy.js';
import { effectiveSkillParams } from '../../../scripts/data/enemy-skill-params.js';
import {
  addDecimals,
  canonicalDecimal,
  isWholeDecimal,
  multiplyDecimals,
  parseDecimal
} from '../../../scripts/data/decimal.js';
import type { DecimalString } from '../../../src/lib/domain/endgame.js';
import {
  bump,
  configs,
  counts,
  damage,
  decimal,
  inventory,
  modeOf,
  resourceProperty,
  resourceTask,
  rows,
  sorted,
  str
} from './source.js';
import type { Counts, Raw } from './source.js';
import { trace, triggerParams } from './traversal.js';
import type { Task, Trace } from './traversal.js';
import { auditHits, energyEffects, revisedScenarios } from './semantics.js';
import type { HitAudit, EnergyEffect } from './semantics.js';
import { energyTotals, revisedCoverage } from './phase2-coverage.js';

const auditDir = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(auditDir, '../../..');
const upstream = path.resolve(process.env.HSR_DATA_ROOT ?? path.join(repo, '../TurnBasedGameData'));
const [option, destination, ...extraArgs] = process.argv.slice(2);
assert(
  ((!option && !destination) || (option === '--output' && destination)) && !extraArgs.length,
  'Usage: audit.ts [--output directory-inside-investigation]'
);
const output = path.resolve(auditDir, destination ?? '.');
assert(
  output === auditDir || output.startsWith(auditDir + path.sep),
  'Output must stay inside the investigation directory'
);
mkdirSync(output, { recursive: true });

function git(directory: string, ...args: string[]) {
  return execFileSync('git', ['--no-optional-locks', '-C', directory, ...args], {
    encoding: 'utf8'
  }).trim();
}
const lock = JSON.parse(readFileSync(path.join(repo, 'upstream.lock.json'), 'utf8'));
const upstreamCommit = git(upstream, 'rev-parse', 'HEAD');
assert.equal(upstreamCommit, lock.turnBasedGameData.commit);
assert.equal(
  git(upstream, 'status', '--porcelain=v1', '--untracked-files=all'),
  '',
  'Audit requires an unmodified pinned source tree'
);
const metadata = {
  upstreamCommit,
  upstreamVersion: git(upstream, 'log', '-1', '--format=%s'),
  repositoryCommit: git(repo, 'rev-parse', 'HEAD')
};

const projectTables = [
  'MonsterTemplateConfig',
  'MonsterCamp',
  'MonsterConfig',
  'MonsterSkillConfig',
  'MonsterStatusConfig',
  'DamageType',
  'HardLevelGroup',
  'EliteGroup'
];
const tableNames = [...projectTables, 'MonsterSkillUniqueConfig'];
const tables: Record<string, Raw[]> = Object.fromEntries(
  await Promise.all(tableNames.map(async (name) => [name, await readTable<Raw>(upstream, name)]))
);
const core = [
  'Config/ConfigAbility',
  'Config/ConfigGlobalModifier',
  'Config/ConfigGlobalTaskListTemplate',
  'Config/ConfigSummonUnit',
  'Config/ConfigCharacter/Monster',
  'Config/ConfigCharacter/BattleEvent',
  'Config/ConfigCharacter/GridFight',
  'Config/ConfigCharacter/FinalityBattle',
  'Config/ConfigCharacter/Avatar',
  'Config/ConfigCharacter/Servant'
];
const templateById = new Map(
  tables.MonsterTemplateConfig.map((row) => [String(row.MonsterTemplateID), row])
);
const stageByMonster = new Map<
  string,
  Array<{ id: string; kind: string; customAbility: boolean }>
>();
for (const stage of await readTable<Raw>(upstream, 'StageConfig')) {
  const ids = new Set(
    rows(stage.MonsterList).flatMap((wave) =>
      Object.entries(wave).flatMap(([slot, id]) => (/^Monster\d+$/.test(slot) ? [String(id)] : []))
    )
  );
  for (const id of ids) {
    const list = stageByMonster.get(id) ?? [];
    list.push({
      id: String(stage.StageID),
      kind: str(stage.StageType),
      customAbility: !!stage.StageAbilityConfig?.length
    });
    stageByMonster.set(id, list);
  }
}
const knownSkillIds = new Map(tables.MonsterSkillConfig.map((row) => [String(row.SkillID), row]));
const skillPointers = new Map(
  tables.MonsterSkillConfig.map((row, index) => [
    String(row.SkillID),
    'ExcelOutput/MonsterSkillConfig.json#/' + index
  ])
);
const uniqueSkillIds = new Map(
  tables.MonsterSkillUniqueConfig.map((row) => [String(row.SkillID), row])
);
const templateFiles = tables.MonsterTemplateConfig.map((row) => str(row.JsonConfig)).filter(
  (file) => file && existsSync(path.join(upstream, file))
);
const raw = inventory(upstream, [
  ...core.flatMap((folder) => configs(upstream, folder)),
  ...templateFiles,
  'Config/ConfigCharacter/ProjectileTemplateConfig.json',
  ...tableNames.map((name) => 'ExcelOutput/' + name + '.json')
]);
console.log('Indexed', raw.statistics.files, 'source files');

// Projection is run in memory. Extra effects do not gate skill definitions or phase visibility.
const domains = buildEnemyDomain({ tables }).enemies;
const membership = new Map<string, Set<string>>();
const names = new Map<string, { enemy: string; skill: string; description: string }>();
const zhConfig = getLocaleConfig('zh-CN');
const zh = await createTextResolver(zhConfig, await loadTextMap(upstream, zhConfig.textMapCode));
for (const config of getPublicLocales()) {
  const resolver =
    config.locale === 'zh-CN'
      ? zh
      : await createTextResolver(config, await loadTextMap(upstream, config.textMapCode));
  const policy = getLocaleProjectionPolicy(config.locale);
  const { enemies } = projectEnemies(domains, {
    resolver,
    extraEffectsById: new Map(),
    elementNameFallbacks: policy.elementLabels,
    specialResistanceLabels: policy.specialResistanceLabels,
    enemyNameFallback: policy.enemyName,
    skillNameFallback: policy.skillName
  });
  const keys = new Set<string>();
  for (const { template, monsters, skillDefinitions } of enemies) {
    const definitions = new Map(skillDefinitions.map((skill) => [skill.id, skill]));
    for (const monster of monsters) {
      const phaseSkills = new Set(monster.skillPhases.flatMap((phase) => phase.skillIds));
      for (const { id } of monster.skills) {
        if (!phaseSkills.has(id)) continue;
        const key = [template.monsterTemplateId, monster.monsterId, id].join(':');
        keys.add(key);
        if (config.locale === 'zh-CN') {
          const definition = definitions.get(id)!;
          names.set(key, {
            enemy: monster.name,
            skill: definition.name,
            description: gameTextToPlain(definition.description)
          });
        }
      }
    }
  }
  membership.set(config.locale, keys);
}
const union = new Set([...membership.values()].flatMap((set) => [...set]));
const both = new Set(
  [...union].filter((key) => [...membership.values()].every((set) => set.has(key)))
);

const scenarios = {
  explicit: { missingBase: undefined, missingRatio: undefined },
  ratio0: { missingBase: undefined, missingRatio: parseDecimal('0') },
  ratio1: { missingBase: undefined, missingRatio: parseDecimal('1') },
  base0Explicit: { missingBase: parseDecimal('0'), missingRatio: undefined },
  base0Ratio0: { missingBase: parseDecimal('0'), missingRatio: parseDecimal('0') },
  base0Ratio1: { missingBase: parseDecimal('0'), missingRatio: parseDecimal('1') }
} as const;
type Scenario = keyof typeof scenarios;
type Coverage =
  'single' | 'by-target' | 'sequential-by-target' | 'per-impact-only' | 'conditional-only';
type Candidate = { coverage: Coverage; values: string[] };
const players = new Set(['primary', 'adjacent', 'all']);
const uncertain = (task: Task) =>
  task.flags.some((flag) => !['shared-entry', 'timeline'].includes(flag));
const ordinary = (task: Task) => task.kind === damage;
const possiblePlayer = (task: Task) => !['self', 'enemy-side'].includes(task.role);
const impactRole = (task: Task) =>
  task.effectiveTarget
    ? task.effectiveTarget + '/' + (task.target || '?')
    : task.role || task.target || '?';

function candidates(
  base: DecimalString | undefined,
  baseMissing: boolean,
  traced: Trace,
  scenario: Scenario
): Candidate | undefined {
  const options = scenarios[scenario];
  const selectedBase = base ?? (baseMissing ? options.missingBase : undefined);
  if (selectedBase === undefined || selectedBase.startsWith('-')) return;
  const hits = traced.tasks.filter((task) => ordinary(task) && possiblePlayer(task));
  const entries = hits.filter(
    (task) =>
      task.context === 'entry-path' &&
      !task.flags.includes('modifier-callback') &&
      !task.flags.includes('other-caster') &&
      !/^(?:DOT|Additional|Indirect)/i.test(String(task.details.attackType ?? ''))
  );
  if (!entries.length) return;
  const value = (task: Task) => {
    const ratio = task.ratio ?? (task.ratioKind === 'missing' ? options.missingRatio : undefined);
    return ratio !== undefined && !ratio.startsWith('-')
      ? canonicalDecimal(multiplyDecimals([selectedBase, ratio]))
      : undefined;
  };
  const values = entries.map((task) => ({ task, value: value(task) }));
  if (values.some((row) => row.value === undefined)) return;
  const concrete = values as { task: Task; value: DecimalString }[];
  const hasHitMutation = traced.tasks.some(
    (task) => task.kind === 'HitDamageSplit' || Object.hasOwn(task.details, 'AttackData_SPHitRatio')
  );
  const mixesTargets =
    entries.some((task) => task.role === 'all') && entries.some((task) => task.role !== 'all');
  const simple =
    !traced.issues.size &&
    entries.length === hits.length &&
    !hasHitMutation &&
    !mixesTargets &&
    entries.every((task) => players.has(task.role) && !uncertain(task));
  if (!simple) {
    const impact = concrete.some(({ task }) =>
      task.flags.some((flag) =>
        ['repeat', 'projectile-callback', 'retarget-context'].includes(flag)
      )
    );
    return {
      coverage: impact ? 'per-impact-only' : 'conditional-only',
      values: [...new Set(concrete.map(({ task, value }) => impactRole(task) + '=' + value))]
    };
  }
  const grouped = new Map<string, DecimalString[]>();
  for (const { task, value } of concrete)
    grouped.set(task.role, [...(grouped.get(task.role) ?? []), value]);
  return {
    coverage:
      entries.length === 1
        ? 'single'
        : grouped.size === entries.length
          ? 'by-target'
          : 'sequential-by-target',
    values: [...grouped].map(
      ([role, amounts]) => role + '=' + canonicalDecimal(addDecimals(amounts))
    )
  };
}

function zeroCoverage() {
  return {
    denominator: 0,
    anyCandidate: counts(),
    fixedComplete: counts(),
    candidateGranularity: {} as Record<string, Counts>,
    noVerifiedNumericDisplay: 0,
    semanticReliableNumeric: 0
  };
}
type CoverageStats = ReturnType<typeof zeroCoverage>;
const coverage = {
  rawRows: Object.fromEntries(
    ['MonsterSkillConfig', 'MonsterSkillUniqueConfig'].map((name) => [name, zeroCoverage()])
  ),
  bindings: zeroCoverage(),
  normalDirectory: zeroCoverage(),
  productUnion: zeroCoverage(),
  productBoth: zeroCoverage(),
  locales: Object.fromEntries([...membership.keys()].map((locale) => [locale, zeroCoverage()]))
};
function include(stats: CoverageStats, results: Partial<Record<Scenario, Candidate>>) {
  stats.denominator++;
  stats.noVerifiedNumericDisplay++;
  for (const key of Object.keys(scenarios)) {
    stats.anyCandidate[key] ??= 0;
    stats.fixedComplete[key] ??= 0;
    const candidate = results[key as Scenario];
    if (!candidate) continue;
    bump(stats.anyCandidate, key);
    const granularities = (stats.candidateGranularity[key] ??= counts());
    bump(granularities, candidate.coverage);
    if (!['conditional-only', 'per-impact-only'].includes(candidate.coverage))
      bump(stats.fixedComplete, key);
  }
}

function fieldStats(skillRows: Raw[]) {
  const distribution = counts();
  const kind = counts();
  const cross: Record<string, Record<string, Counts>> = {};
  for (const row of skillRows) {
    const present = Object.hasOwn(row, 'SPHitBase');
    const value = decimal(row.SPHitBase);
    const form = !present
      ? 'missing'
      : value === undefined
        ? 'anomaly'
        : value === '0'
          ? 'zero'
          : value.startsWith('-')
            ? 'negative'
            : 'positive';
    const keys = [
      form,
      ...(present ? ['present'] : []),
      ...(value !== undefined && !isWholeDecimal(value) ? ['non-integer'] : [])
    ];
    for (const key of keys) bump(kind, key);
    if (value !== undefined) bump(distribution, value);
    const semantics = classifyEnemySkillSource(row, {
      enemyId: 'raw-table',
      skillId: String(row.SkillID)
    });
    for (const [axis, valueOfAxis] of Object.entries({
      skillType: semantics.kind,
      attackType: row.AttackType ?? 'missing',
      skillTag: semantics.tag.code ?? 'missing',
      rawSkillTag: row.SkillTag?.Hash ?? row.SkillTag ?? 'missing',
      phase: rows(row.PhaseList).map(String).join(',') || 'unrestricted'
    })) {
      const values = (cross[axis] ??= {});
      const tally = (values[String(valueOfAxis)] ??= counts());
      for (const key of keys) bump(tally, key);
    }
  }
  for (const label of [
    'missing',
    'present',
    'zero',
    'positive',
    'negative',
    'anomaly',
    'non-integer'
  ])
    kind[label] ??= 0;
  assert.equal(kind.present + kind.missing, skillRows.length);
  return { denominator: skillRows.length, kind, distribution, cross };
}

type Binding = {
  key: string;
  template: string;
  monster: string;
  skill: string;
  name: string;
  enemy: string;
  description: string;
  rank: string;
  mode: string;
  stageTypes: string;
  phase: string;
  trigger: string;
  character: string;
  entry: string;
  entryMode: string;
  base: DecimalString | undefined;
  baseState: string;
  params: unknown;
  issues: string[];
  notes: string[];
  tasks: Task[];
  results: Partial<Record<Scenario, Candidate>>;
  revised: HitAudit;
  energyEffects: EnergyEffect[];
  locales: string;
  status: string;
};
const bindings: Binding[] = [];
const baseCross: Record<string, Counts> = {};
const bindingCounts = counts();
const diagnostics = counts();
const bindingRatio = counts();
const dynamicResolution = counts();
const perRawSkill = new Map<string, Partial<Record<Scenario, Candidate>>>();
const bindingKeys = new Set<string>();
const characterCache = new Map<string, Raw>();
const fileProblems = new Map<string, string>();
for (const monster of tables.MonsterConfig) {
  const templateId = String(monster.MonsterTemplateID);
  const monsterId = String(monster.MonsterID);
  const template = templateById.get(templateId);
  const character = str(template?.JsonConfig);
  if (character && !characterCache.has(character) && !fileProblems.has(character)) {
    try {
      characterCache.set(character, await readRaw<Raw>(upstream, character));
    } catch {
      fileProblems.set(character, 'character-config-unreadable');
    }
  }
  const char = characterCache.get(character);
  const skillIds = Array.isArray(monster.SkillList)
    ? [...new Set(monster.SkillList.map(String))]
    : [];
  const params = triggerParams(
    skillIds.flatMap((id) => knownSkillIds.get(id) ?? []),
    monster
  );
  for (const skillId of skillIds) {
    const skill = knownSkillIds.get(skillId);
    const key = [templateId, monsterId, skillId].join(':');
    assert(!bindingKeys.has(key), 'duplicate binding ' + key);
    bindingKeys.add(key);
    const base = decimal(skill?.SPHitBase);
    const baseMissing = !skill || !Object.hasOwn(skill, 'SPHitBase');
    const trigger = str(skill?.SkillTriggerKey);
    const characterIssue = !template
      ? 'missing-template'
      : !character
        ? 'missing-character-config-path'
        : !char
          ? (fileProblems.get(character) ?? 'missing-character')
          : !skill
            ? 'missing-skill-row'
            : !trigger
              ? 'missing-trigger'
              : undefined;
    const traced: Trace = characterIssue
      ? {
          issues: new Set([characterIssue]),
          notes: new Set(),
          tasks: [],
          entryMode: '',
          entries: [],
          abilityEdges: 0
        }
      : trace(character, char!, monster, trigger, params, raw.index);
    if (skill && base === undefined && !baseMissing) traced.issues.add('invalid-base');
    const results: Binding['results'] = {};
    if (skill)
      for (const scenario of Object.keys(scenarios) as Scenario[]) {
        const result = candidates(base, baseMissing, traced, scenario);
        if (result) results[scenario] = result;
      }
    const best = perRawSkill.get(skillId) ?? {};
    for (const scenario of Object.keys(results) as Scenario[]) {
      const candidate = results[scenario]!;
      if (
        !best[scenario] ||
        ['single', 'by-target', 'sequential-by-target'].includes(candidate.coverage)
      )
        best[scenario] = candidate;
    }
    perRawSkill.set(skillId, best);
    const phase = (skill?.PhaseList ?? []).map(String).join(',') || 'unrestricted';
    const rank = String(template?.Rank ?? 'missing');
    const mode = modeOf(character);
    const stageTypes = sorted(
      new Set((stageByMonster.get(monsterId) ?? []).map(({ kind }) => kind))
    ).join(',');
    const members = [...membership].filter(([, set]) => set.has(key)).map(([locale]) => locale);
    const baseState = baseMissing
      ? 'missing'
      : base === undefined
        ? 'anomaly'
        : base === '0'
          ? 'zero'
          : base.startsWith('-')
            ? 'negative'
            : 'positive';
    const hasDamage = traced.tasks.some(ordinary);
    const hasEntryDamage = traced.tasks.some(
      (task) =>
        ordinary(task) && task.context === 'entry-path' && !task.flags.includes('modifier-callback')
    );
    const hasDiagnostic = traced.issues.size > 0;
    const status =
      results.explicit?.coverage ??
      (hasDiagnostic
        ? 'binding-or-traversal-unresolved'
        : hasDamage
          ? baseMissing
            ? 'base-missing'
            : 'ratio-or-target-unresolved'
          : traced.tasks.length
            ? 'other-effects-only'
            : 'no-damage-task-found');
    const localized = names.get(key);
    const nameSource = runtimeTextSourceFromRef(skill?.SkillName, {
      entity: 'enemy-skill',
      field: 'SkillName',
      id: skillId
    });
    const fallback = !localized && nameSource ? zh.resolve(nameSource) : undefined;
    const fallbackName = fallback?.status === 'available' ? normalizeGameText(fallback.value) : '';
    const enemy =
      localized?.enemy ??
      projectEnemyIdentityText(
        zh,
        domains
          .find((domain) => domain.template.monsterTemplateId === templateId)
          ?.monsters.find((row) => row.monsterId === monsterId)?.nameSource,
        monsterId,
        'MonsterName',
        projectEnemyIdentityText(
          zh,
          domains.find((domain) => domain.template.monsterTemplateId === templateId)?.template
            .nameSource,
          templateId,
          'MonsterTemplateConfig.MonsterName'
        )
      ) ??
      '';
    const normal =
      mode === 'monster-directory' &&
      !traced.tasks.some(
        (task) =>
          task.context === 'entry-path' &&
          /^(?:AetherDivide|GridFight|FinalityBattle|ElationBattle|activity)$/.test(
            modeOf(task.file)
          )
      );
    const revised = auditHits(key, base, baseMissing, traced, normal);
    const independent = energyEffects(key, traced, normal);
    const overrides = Object.fromEntries(
      rows(monster.CustomValues).map((row) => [String(row.BFLIFKBEOPJ), row.MNDFOPKBHKP])
    );
    bindings.push({
      key,
      template: templateId,
      monster: monsterId,
      skill: skillId,
      enemy,
      name: localized?.skill ?? fallbackName,
      description: localized?.description ?? '',
      phase,
      rank,
      mode,
      stageTypes,
      trigger,
      character,
      entry: traced.entries.join(','),
      entryMode: traced.entryMode,
      base,
      baseState,
      params: {
        skill: skill ? effectiveSkillParams(skill, monster) : [],
        ...(Object.keys(overrides).length ? { monsterCustomValues: overrides } : {}),
        ...(monster.DynamicValues?.length ? { monsterDynamicValues: monster.DynamicValues } : {})
      },
      issues: sorted(traced.issues),
      notes: sorted(traced.notes),
      tasks: traced.tasks,
      results,
      revised,
      energyEffects: independent,
      locales: members.join(','),
      status
    });
    for (const dimension of ['rank:' + rank, 'phase:' + phase, 'mode:' + mode]) {
      const tally = (baseCross[dimension] ??= counts());
      bump(tally, baseState);
      if (base !== undefined) bump(tally, 'value:' + base);
    }
    include(coverage.bindings, results);
    if (mode === 'monster-directory') include(coverage.normalDirectory, results);
    if (members.length) include(coverage.productUnion, results);
    if (both.has(key)) include(coverage.productBoth, results);
    for (const locale of members) include(coverage.locales[locale], results);
    bump(bindingCounts, 'status:' + status);
    bump(bindingCounts, 'mode:' + mode);
    if (hasDiagnostic) bump(bindingCounts, 'binding-or-traversal-diagnostic');
    if (traced.abilityEdges) bump(bindingCounts, 'has-cross-ability-edge');
    if (baseState === 'positive' && !hasEntryDamage)
      bump(bindingCounts, 'positive-no-entry-damage');
    if (baseState === 'positive' && !hasDamage) bump(bindingCounts, 'positive-no-damage-in-trace');
    if (baseMissing && hasEntryDamage) bump(bindingCounts, 'missing-base-with-entry-damage');
    if (baseMissing && hasDamage) bump(bindingCounts, 'missing-base-with-damage-in-trace');
    if (traced.tasks.some((task) => resourceTask.test(task.kind)))
      bump(bindingCounts, 'has-independent-resource-task');
    for (const issue of new Set(
      [...traced.issues, ...traced.notes].map((reason) => reason.split(':')[0])
    ))
      bump(diagnostics, issue);
    for (const task of traced.tasks.filter(ordinary)) {
      bump(bindingRatio, task.context + ':' + task.ratioKind);
      if (task.ratioKind === 'dynamic') {
        bump(
          dynamicResolution,
          (task.ratio === undefined ? 'unresolved:' : 'resolved:') + task.dynamic
        );
      }
    }
  }
}
for (const key of union)
  assert(bindingKeys.has(key), 'projected binding missing from trace: ' + key);
const bindingSkillIds = new Set(bindings.map((binding) => binding.skill));
const tableStats = Object.fromEntries(
  ['MonsterSkillConfig', 'MonsterSkillUniqueConfig'].map((name) => {
    for (const row of tables[name]) {
      const results =
        name === 'MonsterSkillConfig' ? (perRawSkill.get(String(row.SkillID)) ?? {}) : {};
      include(coverage.rawRows[name], results);
    }
    return [name, fieldStats(tables[name])];
  })
);
bindings.sort((left, right) => (left.key < right.key ? -1 : left.key > right.key ? 1 : 0));

function tsv(value: unknown): string {
  if (value === undefined) return '';
  return (typeof value === 'object' ? JSON.stringify(value) : String(value))
    .replaceAll('\t', '\\t')
    .replaceAll('\r', '\\r')
    .replaceAll('\n', '\\n');
}
function saveTsv(file: string, header: string[], values: Iterable<unknown[]>) {
  const lines = [header.join('\t')];
  for (const row of values) {
    assert.equal(row.length, header.length, 'wrong column count in ' + file);
    lines.push(row.map(tsv).join('\t'));
  }
  writeFileSync(path.join(output, file), lines.join('\n') + '\n');
}
saveTsv(
  'skill-bindings.tsv',
  [
    'binding',
    'template_id',
    'monster_id',
    'skill_id',
    'skill_row',
    'enemy_zh',
    'skill_zh',
    'rank',
    'mode',
    'stage_types',
    'phase',
    'trigger',
    'character',
    'entry',
    'entry_mode',
    'base_state',
    'sp_hit_base',
    'params',
    'locales',
    'status',
    'ratio_summary',
    'target_summary',
    'issues',
    'notes',
    ...Object.keys(scenarios),
    'phase2a_status',
    'phase2a_zero',
    'phase2a_scope',
    'phase2a_values',
    'phase2a_estimates',
    'phase2a_models',
    'phase2a_reasons',
    'ordinary_energy_operations'
  ],
  bindings.map((binding) => {
    const hits = binding.tasks.filter(ordinary);
    const summary = counts();
    for (const task of hits) bump(summary, task.ratioKind);
    return [
      binding.key,
      binding.template,
      binding.monster,
      binding.skill,
      skillPointers.get(binding.skill),
      binding.enemy,
      binding.name,
      binding.rank,
      binding.mode,
      binding.stageTypes,
      binding.phase,
      binding.trigger,
      binding.character,
      binding.entry,
      binding.entryMode,
      binding.baseState,
      binding.base,
      binding.params,
      binding.locales,
      binding.status,
      summary,
      sorted(new Set(hits.map(impactRole))).join(','),
      binding.issues,
      binding.notes,
      ...Object.keys(scenarios).map((key) => binding.results[key as Scenario]),
      binding.revised.status,
      binding.revised.zero,
      binding.revised.scope,
      binding.revised.values,
      binding.revised.estimates,
      binding.revised.models,
      binding.revised.reasons,
      binding.energyEffects.length
    ];
  })
);
const callPathIds = new Map<string, number>();
function callPathId(chain: string[]) {
  if (!chain.length) return;
  const encoded = JSON.stringify(chain);
  const id = callPathIds.get(encoded) ?? callPathIds.size + 1;
  callPathIds.set(encoded, id);
  return id;
}
function* taskRows() {
  for (const binding of bindings) {
    for (const [index, task] of binding.tasks.entries())
      yield [
        binding.key,
        index,
        task.file,
        task.pointer,
        task.ability,
        task.kind,
        task.context,
        task.flags.join(','),
        callPathId(task.chain),
        task.target,
        task.role,
        task.effectiveTarget,
        task.ratioKind,
        task.ratio,
        task.ratioRaw,
        task.dynamic,
        task.split,
        task.splitKind,
        task.splitDynamic,
        task.multiplicity,
        task.splitRaw,
        task.details
      ];
  }
}
saveTsv(
  'binding-tasks.tsv',
  [
    'binding',
    'occurrence',
    'file',
    'pointer',
    'ability',
    'type',
    'context',
    'flags',
    'call_path',
    'target_alias',
    'target_role',
    'retarget',
    'ratio_kind',
    'ratio_value',
    'raw_ratio',
    'dynamic_source',
    'split_value',
    'split_kind',
    'split_dynamic_source',
    'fixed_execution_count',
    'raw_split',
    'details'
  ],
  taskRows()
);

function* energyRows() {
  for (const binding of bindings) {
    for (const effect of binding.energyEffects) {
      const task = effect.task;
      yield [
        binding.key,
        binding.template,
        binding.monster,
        binding.enemy,
        binding.skill,
        binding.name,
        binding.phase,
        binding.mode,
        binding.stageTypes,
        binding.character,
        task.file,
        task.ability,
        task.pointer,
        effect.occurrence,
        callPathId(task.chain),
        task.context,
        task.flags.join(','),
        task.kind,
        effect.field,
        effect.raw,
        task.details,
        task.target,
        task.effectiveTarget,
        effect.target,
        effect.reads,
        effect.operand,
        effect.function,
        effect.unit,
        effect.value,
        effect.operation,
        effect.evidence,
        binding.locales,
        effect.reasons
      ];
    }
  }
}
saveTsv(
  'energy-effect-bindings.tsv',
  [
    'binding',
    'template_id',
    'monster_id',
    'enemy_zh',
    'skill_id',
    'skill_zh',
    'phase',
    'mode',
    'stage_types',
    'character',
    'file',
    'ability',
    'pointer',
    'occurrence',
    'call_path',
    'context',
    'flags',
    'type',
    'field',
    'raw_operand',
    'task_fields',
    'target_alias',
    'retarget',
    'target_semantics',
    'parameter_source',
    'operand_before_negation',
    'function',
    'unit',
    'signed_value',
    'operation',
    'evidence',
    'locales',
    'reasons'
  ],
  energyRows()
);

saveTsv(
  'call-paths.tsv',
  ['call_path', 'chain'],
  [...callPathIds].map(([chain, id]) => [id, JSON.parse(chain)])
);
const selected: Array<[string, Binding, Task[]]> = [];
function pick(
  label: string,
  predicate: (binding: Binding) => boolean,
  tasks: (binding: Binding) => Task[] = (binding) => binding.tasks.filter(ordinary),
  preferred: string[] = []
) {
  const candidates = bindings.filter(predicate);
  const binding =
    preferred.flatMap((id) => {
      const matching = candidates.filter((row) => row.skill === id);
      return (
        matching.find((row) => row.monster === row.template && row.locales.includes('zh-CN')) ??
        matching[0] ??
        []
      );
    })[0] ??
    candidates.find(
      (row) =>
        row.mode === 'monster-directory' &&
        row.locales.includes('zh-CN') &&
        row.monster === row.template
    ) ??
    candidates.find((row) => row.mode === 'monster-directory') ??
    candidates[0];
  if (binding) selected.push([label, binding, tasks(binding).slice(0, 12)]);
  return binding?.key ?? null;
}
const mainHits = (binding: Binding) =>
  binding.tasks.filter(
    (task) =>
      ordinary(task) && task.context === 'entry-path' && !task.flags.includes('modifier-callback')
  );
const single = (binding: Binding) =>
  binding.results.explicit?.coverage === 'single' && mainHits(binding)[0]?.role === 'primary';
const cases: Record<string, string | null> = {
  dualNonUnit: pick('两种比例均非 1', (b) => b.key === '2023021:202302101:202302104', mainHits),
  tvDrain: pick(
    '圆幕先生独立比例扣能',
    (b) => b.key === '3002010:3002010:300201002',
    (b) => b.tasks.filter((task) => ordinary(task) || task.kind === 'ModifySPNew')
  ),
  tvFlatDrain: pick(
    '同编码的点数扣能',
    (b) => b.key === '3002012:3002012:300201202',
    (b) => b.tasks.filter((task) => task.kind === 'ModifySPNew')
  ),
  singleOne: pick('普通单体、比例 1', (b) => single(b) && mainHits(b)[0]?.ratio === '1', mainHits, [
    '102201001',
    '100402001'
  ]),
  singleFraction: pick(
    '普通单体、非 1 比例',
    (b) => single(b) && mainHits(b)[0]?.ratioKind === 'fraction',
    mainHits
  ),
  missingRatio: pick(
    '无重定向的普通单体缺省比例',
    (b) =>
      b.results.ratio1?.coverage === 'single' &&
      mainHits(b).some((task) => task.ratioKind === 'missing' && task.role === 'primary'),
    mainHits
  ),
  missingRatioControl: pick(
    '单体控制回调缺省比例',
    (b) => b.skill === '200401004' && b.tasks.some((task) => task.ratioKind === 'missing'),
    (b) => b.tasks.filter(ordinary),
    ['200401004']
  ),
  fractionRepeat: pick(
    '重复命中的非 1 比例',
    (b) => b.skill === '101301009' && b.results.explicit?.coverage === 'per-impact-only',
    mainHits,
    ['101301009']
  ),
  explicitZero: pick(
    '常规敌方显式比例 0',
    (b) => b.mode === 'monster-directory' && mainHits(b).some((task) => task.ratioKind === 'zero'),
    mainHits
  ),
  positiveNoHit: pick(
    '有基础值、未找到伤害任务',
    (b) => b.baseState === 'positive' && !b.issues.length && !b.tasks.some(ordinary),
    (b) => b.tasks
  ),
  missingBase: pick(
    '无基础值、存在伤害任务',
    (b) =>
      b.baseState === 'missing' &&
      mainHits(b).length > 0 &&
      b.results.base0Ratio1?.coverage === 'single',
    mainHits
  ),
  splitUnequal: pick(
    '同一击的伤害分段与回能比例不同',
    (b) =>
      ['single', 'sequential-by-target'].includes(b.results.explicit?.coverage ?? '') &&
      mainHits(b).some((task) => task.split !== undefined && task.ratio !== task.split),
    mainHits
  ),
  sequentialOne: pick(
    '同目标多段、比率和等于 1',
    (b) =>
      b.results.explicit?.coverage === 'sequential-by-target' &&
      mainHits(b).every((task) => task.role === 'primary') &&
      canonicalDecimal(addDecimals(mainHits(b).map((task) => task.ratio!))) === '1',
    mainHits
  ),
  sequentialOther: pick(
    '同目标多段、比率和不等于 1',
    (b) =>
      b.results.explicit?.coverage === 'sequential-by-target' &&
      mainHits(b).every((task) => task.role === 'primary') &&
      canonicalDecimal(addDecimals(mainHits(b).map((task) => task.ratio!))) !== '1',
    mainHits
  ),
  sequentialMissing: pick(
    '多段带缺省比例',
    (b) =>
      mainHits(b).length > 1 &&
      mainHits(b).some((task) => task.ratioKind === 'missing') &&
      mainHits(b).some((task) => task.ratio !== undefined)
  ),
  blast: pick(
    '扩散主目标及相邻目标',
    (b) =>
      b.results.explicit?.coverage === 'by-target' &&
      b.results.explicit.values.some((value) => value.startsWith('primary=')) &&
      b.results.explicit.values.some((value) => value.startsWith('adjacent=')),
    mainHits
  ),
  blastDifferent: pick(
    '扩散主、邻比例不同',
    (b) =>
      b.results.explicit?.coverage === 'by-target' &&
      b.results.explicit.values.length === 2 &&
      b.results.explicit.values[0].split('=')[1] !== b.results.explicit.values[1].split('=')[1] &&
      mainHits(b).some((task) => task.role === 'primary') &&
      mainHits(b).some((task) => task.role === 'adjacent'),
    mainHits
  ),
  all: pick(
    '全体攻击',
    (b) => b.results.explicit?.coverage === 'single' && mainHits(b)[0]?.role === 'all',
    mainHits,
    ['100402004']
  ),
  bounce: pick(
    '弹射或重复随机选目标',
    (b) => b.skill === '401401207' && mainHits(b).length > 0,
    mainHits,
    ['401401207']
  ),
  bounceEnhanced: pick(
    '强化弹射',
    (b) => b.skill === '401401208' && mainHits(b).length > 0,
    mainHits,
    ['401401208']
  ),
  projectile: pick(
    '投射物命中回调',
    (b) => mainHits(b).some((task) => task.flags.includes('projectile-callback')),
    mainHits
  ),
  dynamic: pick(
    '动态比例',
    (b) =>
      mainHits(b).some((task) => task.ratioKind === 'dynamic' && possiblePlayer(task)) &&
      b.base !== undefined,
    mainHits
  ),
  dot: pick(
    '持续伤害与引爆',
    (b) => b.skill === '300305105',
    (b) => b.tasks.filter((task) => ordinary(task) || /Damage/.test(task.kind)),
    ['300305105']
  ),
  friendly: pick(
    '死亡效果与敌方友伤',
    (b) => b.skill === '201201002',
    (b) => b.tasks,
    ['201201002']
  ),
  resource: pick(
    '普通能量独立修改',
    (b) =>
      b.tasks.some(
        (task) =>
          /^ModifySP(?:New)?$/.test(task.kind) &&
          task.context === 'entry-path' &&
          !task.flags.includes('modifier-callback') &&
          possiblePlayer(task)
      ) && b.mode === 'monster-directory',
    (b) => b.tasks.filter((task) => resourceTask.test(task.kind))
  ),
  activityResource: pick(
    '活动能量或特殊资源修改',
    (b) =>
      b.mode !== 'monster-directory' &&
      b.tasks.some((task) => resourceTask.test(task.kind) || resourceProperty(task.details)),
    (b) => b.tasks.filter((task) => resourceTask.test(task.kind))
  ),
  splitDamage: pick(
    '伤害分摊任务',
    (b) => b.tasks.some((task) => task.kind === 'HitDamageSplit'),
    (b) => b.tasks.filter((task) => task.kind === 'HitDamageSplit')
  )
};
const variants = new Map<string, Binding[]>();
for (const binding of bindings) {
  if (binding.results.explicit) {
    const signature = binding.skill;
    variants.set(signature, [...(variants.get(signature) ?? []), binding]);
  }
}
const difference = [...variants.values()].find(
  (group) => new Set(group.map((binding) => JSON.stringify(binding.results.explicit))).size > 1
);
if (difference) {
  const first = difference[0];
  const second = difference.find(
    (b) => JSON.stringify(b.results.explicit) !== JSON.stringify(first.results.explicit)
  )!;
  cases.variantA = first.key;
  cases.variantB = second.key;
  selected.push(
    ['同 SkillID 变体 A', first, mainHits(first).slice(0, 12)],
    ['同 SkillID 变体 B', second, mainHits(second).slice(0, 12)]
  );
}

function md(value: unknown): string {
  return tsv(value).replaceAll('|', '\\|').replaceAll('<', '&lt;');
}
function stageExamples(monsterId: string) {
  const examples = stageByMonster.get(monsterId) ?? [];
  if (!examples.length) return [];
  const standard = examples.filter(({ customAbility }) => !customAbility);
  const selected = (standard.length ? standard : examples).slice(0, 3);
  return [
    '- StageConfig 直接名单样本 · ' +
      selected
        .map(
          ({ id, kind, customAbility }) =>
            id + ' ' + kind + (customAbility ? '（有 StageAbility）' : '')
        )
        .join('、')
  ];
}
const caseDoc = [
  '# 候选案例索引',
  '',
  '由脚本生成。保留 Phase 1 两因子候选以供对照。Phase 2A 记录三因子候选、证据分类和独立能量操作。技能名来自上游简中投影或 TextMap。',
  '配置引用以 TurnBasedGameData 为根，井号后是零基 JSON Pointer。每例最多列 12 个节点，完整链见 binding-tasks.tsv 和 call-paths.tsv。',
  ''
];
for (const [label, binding, tasks] of selected) {
  caseDoc.push(
    '## ' + label,
    '',
    '- ' + [binding.enemy, binding.name, binding.key].map(md).join(' · '),
    '- 配置与阶段 · ' +
      md(
        [binding.mode, binding.phase, binding.trigger, binding.entry, binding.entryMode].join(' · ')
      ),
    '- Character Config · `' + md(binding.character) + '`',
    '- 技能表行 · `' + md(skillPointers.get(binding.skill)) + '`',
    ...stageExamples(binding.monster),
    '- 基础值与生效参数 · ' +
      md(binding.base ?? binding.baseState) +
      ' · `' +
      md(binding.params) +
      '`',
    ...(binding.description ? ['- 技能描述 · ' + md(binding.description)] : []),
    '- Phase 1 候选 · `' + md(binding.results) + '`',
    '- Phase 2A · `' + md(binding.revised) + '`',
    '- 主要限制 · ' + md([binding.status, ...binding.issues.slice(0, 6)].join(' · ')),
    '',
    '| Ability / 任务 | 原始位置 | 目标 | 比例 / 分段 / 动态源 | 上下文 / 参数 |',
    '| --- | --- | --- | --- | --- |'
  );
  for (const task of tasks)
    caseDoc.push(
      '| ' +
        [
          task.ability + ' / ' + task.kind,
          task.file + '#' + task.pointer,
          task.target + ' ' + task.effectiveTarget,
          JSON.stringify([
            task.ratioRaw ?? task.ratioKind,
            task.splitRaw ?? task.splitKind,
            task.dynamic,
            task.splitDynamic,
            task.multiplicity,
            task.ratio
          ]),
          [
            ...task.flags,
            Object.keys(task.details).length ? JSON.stringify(task.details) : ''
          ].join(' ')
        ]
          .map(md)
          .join(' | ') +
        ' |'
    );
  caseDoc.push('');
}
const steps = {
  scope:
    'Raw inventory has no reachability semantics. Explicit bindings use the MonsterConfig.SkillList triples.',
  rawRows:
    'Each row is counted once. Candidate coverage requires at least one concrete binding of that exact table row; fixed coverage requires at least one fixed binding. Unique rows never borrow regular row candidates.',
  product:
    'In-memory production domain/projection per locale. A binding is visible if its projected definition is present in at least one phase. Union and intersection deduplicate the same triple.',
  complete:
    'Only single, by-target and sequential-by-target are complete within the recognized entry trace. Conditional/per-impact candidates include unresolved runtime context; they are never counted as fixed-complete.',
  runtime:
    'coverage records the original Phase 1 model; phase2a uses the maintainer observations and distinguishes full, per-impact and partial values. A missing effect or a zero does not count toward numeric display.',
  modes:
    'Mode groups Character Config directory and known file families. Stage types join only direct StageConfig.MonsterList occurrences by concrete MonsterID. Neither proves exclusive mode ownership or stage availability.',
  taskIdentity:
    'Repeated references have separate occurrence rows. Ratio categories for source nodes use the raw browser-independent inventory, not occurrence counts.'
};
const bySkill = new Map<string, Binding[]>();
for (const binding of bindings) {
  const group = bySkill.get(binding.skill) ?? [];
  group.push(binding);
  bySkill.set(binding.skill, group);
}
const bindingGroups = (predicate: (binding: Binding) => boolean) =>
  revisedCoverage(bindings.filter(predicate).map((binding) => [binding]));
const phase2a = {
  scenarios: revisedScenarios,
  evidenceSource: 'maintainer-evidence.md',
  grouping:
    'One concrete triple, or one raw skill row with any qualifying binding. Combined hit and resource effects must coexist in one binding.',
  models:
    'Within a same-source hit list and target: product, divide by the used split-weight sum, or avoid reapplying a nonunit split to an already nonunit hit ratio. Normalization is a sensitivity test for linear explicit split groups.',
  disclosure:
    'Totals omit zero effects and partial data. An unknown hit ratio is never published as 1. Evidence for zero-base applies to closed ownership only.',
  rawRows: {
    MonsterSkillConfig: revisedCoverage(
      tables.MonsterSkillConfig.map((row) => bySkill.get(String(row.SkillID)) ?? [])
    ),
    MonsterSkillUniqueConfig: revisedCoverage(tables.MonsterSkillUniqueConfig.map(() => []))
  },
  bindings: bindingGroups(() => true),
  normalDirectory: bindingGroups((binding) => binding.mode === 'monster-directory'),
  productUnion: bindingGroups((binding) => union.has(binding.key)),
  productBoth: bindingGroups((binding) => both.has(binding.key)),
  locales: Object.fromEntries(
    [...membership].map(([locale, keys]) => [
      locale,
      bindingGroups((binding) => keys.has(binding.key))
    ])
  ),
  independentEnergy: {
    all: energyTotals(bindings.flatMap((binding) => binding.energyEffects)),
    productUnion: energyTotals(
      bindings
        .filter((binding) => union.has(binding.key))
        .flatMap((binding) => binding.energyEffects)
    )
  }
};
const stats = {
  metadata,
  steps,
  scenarios,
  tableStats,
  relations: {
    regularDistinctSkillIds: knownSkillIds.size,
    uniqueDistinctSkillIds: uniqueSkillIds.size,
    overlap: [...uniqueSkillIds.keys()].filter((id) => knownSkillIds.has(id)),
    uniqueListed: [...uniqueSkillIds.keys()].filter((id) => bindingSkillIds.has(id)),
    regularUnbound: sorted([...knownSkillIds.keys()].filter((id) => !bindingSkillIds.has(id))),
    missingRegular: sorted([...bindingSkillIds].filter((id) => !knownSkillIds.has(id)))
  },
  source: raw.statistics,
  coverage,
  phase1Baseline: JSON.parse(readFileSync(path.join(auditDir, 'phase1-coverage.json'), 'utf8')),
  phase2a,
  bindings: {
    counts: bindingCounts,
    baseCross,
    diagnostics,
    ratioByContext: bindingRatio,
    dynamicResolution
  },
  cases
};
writeFileSync(path.join(output, 'field-statistics.json'), JSON.stringify(stats, null, 2) + '\n');
writeFileSync(path.join(output, 'case-index.md'), caseDoc.join('\n').trimEnd() + '\n');
console.log(
  'Wrote',
  bindings.length,
  'bindings;',
  bindings.reduce((size, binding) => size + binding.tasks.length, 0),
  'task occurrences'
);
