import {
  addDecimals,
  canonicalDecimal,
  multiplyDecimals,
  parseDecimal
} from '../../../scripts/data/decimal.js';
import type { DecimalString } from '../../../src/lib/domain/endgame.js';
import { damage, decimal, object } from './source.js';
import type { Raw } from './source.js';
import type { Task, Trace } from './traversal.js';

const zero = parseDecimal('0');
const one = parseDecimal('1');
const sum = (values: DecimalString[]) => canonicalDecimal(addDecimals(values));
const product = (...values: DecimalString[]) => canonicalDecimal(multiplyDecimals(values));
const nonnegative = (value?: DecimalString) => value !== undefined && !value.startsWith('-');
const players = new Set(['primary', 'adjacent', 'all']);
const enemyOnly = new Set(['self', 'enemy-side']);
const castPath = (task: Task) =>
  task.context === 'entry-path' &&
  !task.flags.some((flag) =>
    [
      'modifier-callback',
      'other-caster',
      'inserted-action',
      'external-ability',
      'external-definition'
    ].includes(flag)
  );
const ordinaryHit = (task: Task) =>
  task.kind === damage &&
  !task.details.isNotHit &&
  !task.details.isIndirect &&
  (task.details.attackType === undefined || task.details.attackType === 'Normal');
const straight = (task: Task) =>
  task.flags.every((flag) => flag === 'repeat' && task.multiplicity !== undefined);
const potentialHit = (task: Task) => task.kind === damage && !enemyOnly.has(task.role);
const hitMutation = (task: Task) =>
  task.kind === 'HitDamageSplit' || Object.hasOwn(task.details, 'AttackData_SPHitRatio');
const knownAlternateDamage = (task: Task) =>
  !enemyOnly.has(task.role) &&
  /^(?:DamageBy(?!AttackProperty)|LoseHP|SetHP|ForceKill|KillEntity|TriggerDot)/.test(task.kind);

export const revisedScenarios = {
  three_factor_explicit: {},
  three_factor_split1: { split: one },
  three_factor_base0: { split: one, base: zero },
  three_factor_ratio1: { split: one, ratio: one },
  three_factor_all_defaults: { split: one, base: zero, ratio: one }
} satisfies Record<string, { base?: DecimalString; split?: DecimalString; ratio?: DecimalString }>;
type RevisedScenario = keyof typeof revisedScenarios;
const scenarioKeys = Object.keys(revisedScenarios) as RevisedScenario[];

type Factors = { task: Task; ratio: DecimalString; split: DecimalString };
type Estimate = { scope: 'complete' | 'partial'; values: string[] };
type ModelGroup = {
  target: string;
  origin: string;
  context: 'linear' | 'conditional';
  tasks: number;
  splitSum: string;
  configured: number;
  unweighted: string;
  product: string;
  embedded: string;
  normalized: string;
  doubleWeighted: number;
};
export type HitAudit = {
  status:
    | 'maintainer-confirmed'
    | 'derived-complete'
    | 'derived-per-impact'
    | 'partial'
    | 'candidate'
    | 'unresolved'
    | 'no-effect';
  zero?: 'maintainer-confirmed' | 'inferred-default' | 'explicit';
  scope?: 'complete' | 'per-impact';
  values?: string[];
  estimates: Partial<Record<RevisedScenario, Estimate>>;
  models: ModelGroup[];
  reasons: string[];
};

function factors(
  task: Task,
  options: { split?: DecimalString; ratio?: DecimalString }
): Factors | undefined {
  const ratio = task.ratio ?? (task.ratioKind === 'missing' ? options.ratio : undefined);
  const split = task.split ?? (task.splitKind === 'missing' ? options.split : undefined);
  if (ratio === undefined || split === undefined || !nonnegative(ratio) || !nonnegative(split))
    return;
  return { task, ratio, split };
}
function impactRole(task: Task) {
  return task.effectiveTarget
    ? task.effectiveTarget + '/' + (task.target || '?')
    : task.role || task.target || '?';
}
function eventGroups(hits: Task[]) {
  const groups = new Map<string, Task[]>();
  for (const task of hits) {
    const key = JSON.stringify([
      task.chain,
      task.file,
      task.pointer.slice(0, task.pointer.lastIndexOf('/')),
      impactRole(task)
    ]);
    const group = groups.get(key) ?? [];
    group.push(task);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function compareModels(hits: Task[], base: DecimalString) {
  const groups: ModelGroup[] = [];
  const issues = new Set<string>();
  for (const tasks of eventGroups(hits)) {
    const configured = tasks.filter((task) => task.splitKind !== 'missing').length;
    if (!configured) continue;
    const mixed = configured !== tasks.length;
    if (mixed) issues.add('split-mixed-explicit-and-missing');
    const group = tasks.flatMap((task) => factors(task, { split: one }) ?? []);
    if (group.length !== tasks.length) {
      issues.add('split-group-unresolved');
      continue;
    }
    const splitSum = sum(group.map(({ split }) => split));
    const weighted = sum(
      group.map(({ ratio, split, task }) => product(base, ratio, split, task.multiplicity ?? one))
    );
    const unweighted = sum(
      group.map(({ ratio, task }) => product(base, ratio, task.multiplicity ?? one))
    );
    // Competing interpretation: when both factors vary, the hit ratio already
    // includes the subdivision. Uniform ratio 1 still needs allocation.
    const doubleWeighted = group.filter(
      ({ ratio, split }) => ratio !== one && split !== one
    ).length;
    const embedded = sum(
      group.map(({ ratio, split, task }) =>
        product(base, ratio, ratio !== one && split !== one ? one : split, task.multiplicity ?? one)
      )
    );
    const nonunitSum = splitSum !== one;
    const task = group[0].task;
    const context = group.every(({ task }) => straight(task)) ? 'linear' : 'conditional';
    if (nonunitSum) issues.add('split-weight-sum-not-one');
    if (doubleWeighted) issues.add('both-ratios-non-unit');
    // Keep the quotient exact without assuming engine rounding.
    const normalized =
      context !== 'linear' || mixed || splitSum === zero
        ? 'unknown'
        : splitSum === one
          ? weighted
          : weighted + '/' + splitSum;
    groups.push({
      target: impactRole(task),
      origin: task.file + '#' + task.pointer.slice(0, task.pointer.lastIndexOf('/')),
      context,
      tasks: group.length,
      splitSum,
      configured,
      unweighted,
      product: weighted,
      embedded,
      normalized,
      doubleWeighted
    });
  }
  return { groups, issues: [...issues] };
}

function estimate(
  hits: Task[],
  base: DecimalString,
  closed: boolean,
  scenario: RevisedScenario
): Estimate | undefined {
  const resolved = hits.flatMap((task) => factors(task, revisedScenarios[scenario]) ?? []);
  if (!resolved.length) return;
  if (!closed || hits.length !== resolved.length) {
    return {
      scope: 'partial',
      values: [
        ...new Set(
          resolved.map(
            ({ task, ratio, split }) => impactRole(task) + '=' + product(base, ratio, split)
          )
        )
      ]
    };
  }
  const totals = new Map<string, DecimalString[]>();
  for (const { task, ratio, split } of resolved) {
    const entries = totals.get(task.role) ?? [];
    entries.push(product(base, ratio, split, task.multiplicity ?? one));
    totals.set(task.role, entries);
  }
  return {
    scope: 'complete',
    values: [...totals].map(([role, values]) => role + '=' + sum(values))
  };
}

function bounceShape(task: Task) {
  return (
    task.target === 'ParamEntity' &&
    /^(?:AllEnemy|TauntOrRandomEnemy):random:1$/.test(task.effectiveTarget) &&
    task.flags.includes('repeat') &&
    task.flags.every((flag) =>
      ['repeat', 'retarget-context', 'conditional', 'task-list-owner:Retarget'].includes(flag)
    )
  );
}

export function auditHits(
  binding: string,
  base: DecimalString | undefined,
  baseMissing: boolean,
  traced: Trace,
  normal: boolean
): HitAudit {
  const potential = traced.tasks.filter(potentialHit);
  const hits = potential.filter((task) => castPath(task) && ordinaryHit(task));
  const risk = traced.tasks.some(hitMutation);
  const alternate = traced.tasks.some(knownAlternateDamage);
  const exclusiveTargets =
    hits.some((task) => task.role === 'all') && hits.some((task) => task.role !== 'all');
  const closedSource =
    hits.length > 0 &&
    !traced.issues.size &&
    !risk &&
    !alternate &&
    hits.length === potential.length;
  const closed =
    closedSource &&
    !exclusiveTargets &&
    hits.every((task) => straight(task) && players.has(task.role));
  const estimates: HitAudit['estimates'] = {};
  for (const name of scenarioKeys) {
    const options: { base?: DecimalString; split?: DecimalString; ratio?: DecimalString } =
      revisedScenarios[name];
    const selectedBase = base ?? (baseMissing ? options.base : undefined);
    if (selectedBase === undefined || !nonnegative(selectedBase)) continue;
    const result = estimate(hits, selectedBase, closed, name);
    if (result) estimates[name] = result;
  }

  const comparable = hits.flatMap((task) => factors(task, { split: one }) ?? []);
  const comparisons = base !== undefined ? compareModels(hits, base) : { groups: [], issues: [] };
  const reasons = new Set<string>(comparisons.issues);
  if (!normal) reasons.add('mode-scope');
  if (baseMissing && potential.length) reasons.add('base-missing');
  if (traced.issues.size) reasons.add('binding-or-traversal');
  if (risk) reasons.add('damage-data-mutation');
  if (alternate || hits.length !== potential.length) reasons.add('special-or-unowned-hit');
  if (exclusiveTargets) reasons.add('overlapping-target-groups');
  if (hits.some((task) => !straight(task) || !players.has(task.role)))
    reasons.add('runtime-path-or-target');
  if (hits.some((task) => task.ratioKind === 'missing')) reasons.add('hit-ratio-missing');
  if (hits.some((task) => task.ratio === undefined && task.ratioKind !== 'missing'))
    reasons.add('hit-ratio-unresolved');
  if (hits.some((task) => task.split === undefined && task.splitKind !== 'missing'))
    reasons.add('split-ratio-unresolved');
  const splitHits = hits.some((task) => task.splitKind !== 'missing');
  const repeated = hits.some((task) => task.flags.includes('repeat'));
  const projectile = hits.some((task) => task.flags.includes('projectile-callback'));
  if (repeated && projectile) reasons.add('loop-and-projectile');
  if (splitHits && repeated) reasons.add('split-and-loop');
  if (splitHits && projectile) reasons.add('split-and-projectile');
  if (splitHits && repeated && projectile) reasons.add('split-loop-and-projectile');
  if (potential.some((task) => task.details.isNotHit)) reasons.add('is-not-hit');

  const result: HitAudit = {
    status: 'unresolved',
    estimates,
    models: comparisons.groups,
    reasons: [...reasons].sort()
  };
  const standard = estimates.three_factor_split1;
  const withBase = estimates.three_factor_base0;
  if (binding === '2034010:2034010:203401003' && baseMissing && withBase?.scope === 'complete') {
    return { ...result, status: 'maintainer-confirmed', zero: 'maintainer-confirmed' };
  }
  if (standard?.scope === 'complete' && normal && !comparisons.issues.length) {
    const values = standard.values;
    if (values.every((value) => value.endsWith('=0')))
      return { ...result, status: 'no-effect', zero: 'explicit' };
    const observed =
      (binding === '2004010:2004010:200401006' || binding === '1013010:1013010:101301009') &&
      values.length === 1 &&
      values[0] === 'primary=10';
    return {
      ...result,
      status: observed ? 'maintainer-confirmed' : 'derived-complete',
      scope: 'complete',
      values
    };
  }
  if (baseMissing && withBase?.scope === 'complete' && normal) {
    return { ...result, status: 'no-effect', zero: 'inferred-default' };
  }
  if (
    closedSource &&
    !closed &&
    normal &&
    base !== undefined &&
    base !== zero &&
    !comparisons.issues.length &&
    hits.every(bounceShape) &&
    comparable.length === hits.length
  ) {
    const byStage = new Map<string, Set<string>>();
    for (const { task, ratio, split } of comparable) {
      const stage = task.effectiveTarget.startsWith('TauntOrRandomEnemy') ? 'initial' : 'follow-up';
      const values = byStage.get(stage) ?? new Set<string>();
      values.add(product(base, ratio, split));
      byStage.set(stage, values);
    }
    if ([...byStage.values()].every((values) => values.size === 1)) {
      const values = new Set([...byStage.values()].flatMap((amounts) => [...amounts]));
      const single = [...values][0];
      if (values.size > 1 || single !== '0') {
        return {
          ...result,
          status: 'derived-per-impact',
          scope: 'per-impact',
          values:
            values.size === 1
              ? ['impact=' + single]
              : [...byStage].map(([stage, amounts]) => stage + '=' + [...amounts][0])
        };
      }
    }
  }
  if (!potential.length && !traced.issues.size && !alternate && !risk) {
    return { ...result, status: 'no-effect' };
  }
  result.status =
    standard?.scope === 'complete'
      ? 'candidate'
      : Object.values(estimates).some((value) => value.scope === 'partial')
        ? 'partial'
        : Object.keys(estimates).length
          ? 'candidate'
          : 'unresolved';
  return result;
}

const spFields = [
  'AddValue',
  'FixedAddValue',
  'AddMaxSPRatio',
  'FixedAddMaxSPRatio',
  'SetValue',
  'SetMaxSPRatio',
  'AddRatio',
  'FixedAddRatio'
] as const;
const spTarget: Record<string, string> = {
  AbilityTargetEntity: 'primary',
  AbilityTargetAdjoinEntity: 'adjacent',
  AllEnemy: 'all',
  AllLightTeam: 'all-light-team',
  AllLightTeamOnlyAddSPOnceForServant: 'all-ordinary-player/servant-filter',
  'AllEnemy.RemoveServant': 'all-ordinary-player',
  Caster: 'self',
  AllTeammate: 'enemy-side',
  ParamEntity: 'context-entity',
  ModifierOwnerEntity: 'modifier-owner'
};
const playerTargets = new Set([
  'primary',
  'adjacent',
  'all',
  'all-ordinary-player',
  'all-ordinary-player/servant-filter'
]);
export const isOrdinaryEnergy = (task: Task) =>
  task.kind === 'ModifySP' || task.kind === 'ModifySPNew';
export type EnergyEffect = {
  task: Task;
  occurrence: number;
  field: string;
  function: string;
  unit: 'points' | 'max-ratio' | 'unspecified-ratio' | 'unknown';
  value?: DecimalString;
  operation: string;
  target: string;
  evidence: 'maintainer-confirmed' | 'derived' | 'configuration-candidate' | 'unresolved';
  reasons: string[];
  raw?: unknown;
  reads?: string;
  operand?: unknown;
};

function nonplayerTarget(task: Task) {
  if (/BattleEvent/.test(task.target)) return 'battle-event';
  if (/Servant|Summon/.test(task.target)) return 'summon-or-servant';
  if (/Random/.test(task.effectiveTarget || task.target)) return 'random-context';
  return 'unmapped';
}

export function energyEffects(binding: string, traced: Trace, normal: boolean): EnergyEffect[] {
  return traced.tasks.flatMap((task, occurrence) => {
    if (!isOrdinaryEnergy(task)) return [];
    const legacy = task.kind === 'ModifySP';
    const fields: string[] = legacy
      ? ['ModifyValue']
      : spFields.filter((key) => Object.hasOwn(task.details, key));
    if (!fields.length) fields.push('');
    return fields.map((field): EnergyEffect => {
      const input = task.details[field];
      const entry: Raw = object(input) ? input : {};
      const value = decimal(
        entry.resolved ?? entry.FixedValue ?? (!object(input) ? input : undefined)
      );
      const command = legacy
        ? String(task.details.ModifyFunction ?? '')
        : /^Set/.test(field)
          ? 'Set'
          : field
            ? 'Add'
            : '';
      const unit = !field
        ? 'unknown'
        : /MaxSPRatio/.test(field)
          ? 'max-ratio'
          : /AddRatio$/.test(field)
            ? 'unspecified-ratio'
            : 'points';
      const target = spTarget[task.target] ?? nonplayerTarget(task);
      const reasons: string[] = [];
      if (fields.length !== 1 || !field) reasons.push('ambiguous-operand-fields');
      if (value === undefined) reasons.push('unresolved-operand');
      if (unit === 'unspecified-ratio') reasons.push('unknown-ratio-basis');
      if (!['Add', 'Set'].includes(command)) reasons.push('unsupported-operation');
      if (!playerTargets.has(target)) reasons.push('target-attribution');
      if (!castPath(task) || !straight(task) || traced.issues.size) reasons.push('runtime-path');
      if (!normal) reasons.push('mode-scope');
      const operation =
        value === undefined || !['Add', 'Set'].includes(command) || fields.length !== 1 || !field
          ? 'unknown'
          : command === 'Set'
            ? value === zero
              ? 'clear'
              : unit === 'max-ratio' && value === one
                ? 'refill'
                : 'set'
            : value === zero
              ? 'zero-delta'
              : value.startsWith('-')
                ? 'drain'
                : 'restore';
      const observed =
        binding === '3002010:3002010:300201001' &&
        field === 'AddMaxSPRatio' &&
        value === '0.5' &&
        target === 'primary';
      const evidence =
        operation === 'unknown'
          ? 'unresolved'
          : reasons.length
            ? 'configuration-candidate'
            : observed
              ? 'maintainer-confirmed'
              : 'derived';
      return {
        task,
        occurrence,
        field,
        function: command,
        unit,
        value,
        operation,
        target,
        evidence,
        reasons,
        raw: entry.raw ?? input,
        reads: entry.reads,
        operand: entry.operand
      };
    });
  });
}
