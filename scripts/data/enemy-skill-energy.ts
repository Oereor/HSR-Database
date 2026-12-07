import { lookupEnemyModifier, modifierName, type ModifierLookup } from './enemy-skill-modifiers.js';
import type { DecimalString } from '../../src/lib/domain/endgame.js';
import type {
  EnemySkillEnergyChange,
  EnemySkillEnergyTarget,
  EnemySkillHitEnergy
} from '../../src/lib/domain/types.js';
import { addDecimals, canonicalDecimal, compareDecimals, multiplyDecimals } from './decimal.js';
import { skillDecimal } from './enemy-skill-params.js';
import {
  abilityTaskTree,
  childTask,
  DAMAGE_TASK,
  targetAlias,
  visitTasks,
  type EnemyTaskNode,
  type EnemyTaskRaw as Raw
} from './enemy-skill-tasks.js';

const ZERO = '0' as DecimalString;
const ONE = '1' as DecimalString;
const NEGATIVE_ONE = '-1' as DecimalString;
const TYPE_PREFIX = 'RPG.GameCore.';
const MAX_TASK_VISITS = 4096;

type Target = EnemySkillEnergyTarget | 'left' | 'right' | 'selected' | 'other-side';
type HitReason =
  | 'binding'
  | 'execution-path'
  | 'condition'
  | 'loop-count'
  | 'target'
  | 'other-caster'
  | 'nonstandard-hit'
  | 'callback'
  | 'base-unresolved'
  | 'ratio-missing'
  | 'ratio-unresolved'
  | 'split-unresolved'
  | 'damage-data-mutation';
type ChangeReason =
  | 'execution-path'
  | 'condition'
  | 'loop-count'
  | 'target'
  | 'callback'
  | 'unsupported-operation'
  | 'value-unresolved'
  | 'set-points'
  | 'set-max-energy-ratio';

export interface EnemySkillEnergyAudit {
  ordinaryHit: boolean;
  hitStatus: 'complete' | 'per-hit' | 'zero-explicit' | 'zero-derived' | 'no-effect' | 'unresolved';
  hitReasons: HitReason[];
  changeReasons: ChangeReason[];
}

type ResolvedField = { state: 'value'; value: DecimalString } | { state: 'missing' | 'unresolved' };

interface Hit {
  target: Target;
  value: DecimalString;
  usedDefaultBase: boolean;
  stage?: 'initial' | 'subsequent';
}

interface Trace {
  hits: Hit[];
  changes: EnemySkillEnergyChange[];
  mayStop?: boolean;
}

interface Frame {
  primary?: Target;
  selected?: Target;
  localParams: boolean;
}

interface EnergySource {
  entry?: string;
  declared: ReadonlySet<string>;
  target: unknown;
  base: unknown;
  abilities: ReadonlyMap<string, Raw>;
  modifierLookup?: ModifierLookup;
  resolve: (value: unknown, task?: Raw) => DecimalString | undefined;
  prepareAbility?: (ability: Raw) => void;
  choose?: (task: Raw) => boolean | undefined;
}

export interface SelectedHitLoop {
  ability: EnemyTaskNode;
  loop: EnemyTaskNode;
  damageTasks: readonly Raw[];
}

const EMPTY: Trace = { hits: [], changes: [] };

const wholePlayerSide = new Set([
  'AllEnemy',
  'AllLightTeam',
  'AllLightTeamOnlyAddSPOnceForServant',
  'AllEnemy.RemoveServant'
]);
const playerSingle = new Set(['EnemySelect', 'TauntOrRandomEnemy', 'RandomEnemy']);
const otherSide = new Set(['Caster', 'AllTeammate', 'AllDarkTeam', 'FriendSelect', 'Self']);

function stringValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  const wrapped = (value as Raw | undefined)?.Value;
  return typeof wrapped === 'string' ? wrapped : undefined;
}

function primaryTarget(value: unknown): Target | undefined {
  const alias = targetAlias(value) ?? '';
  if (wholePlayerSide.has(alias)) return 'all';
  if (playerSingle.has(alias)) return 'primary';
  if (otherSide.has(alias)) return 'other-side';
}

function taskTarget(value: unknown, frame: Frame): Target | undefined {
  const alias = targetAlias(value);
  switch (alias) {
    case 'AbilityTargetEntity':
      return frame.primary;
    case 'AbilityTargetAdjoinEntity':
      return frame.primary === 'primary' ? 'adjacent' : undefined;
    case 'AbilityTargetLeftEntity':
      return frame.primary === 'primary' ? 'left' : undefined;
    case 'AbilityTargetRightEntity':
      return frame.primary === 'primary' ? 'right' : undefined;
    case 'ParamEntity':
      return frame.selected;
    default:
      return primaryTarget(alias);
  }
}

function regularDamage(row: Raw): boolean {
  const attack = row.AttackProperty;
  return (
    row.$type === DAMAGE_TASK &&
    !!attack &&
    !attack.IsNotHit &&
    (!attack.AttackType || attack.AttackType === 'Normal') &&
    !row.OverrideAttacker &&
    !row.OverrideDamagePropertySource &&
    !row.IsConvert
  );
}

function hitTask(row: Raw): boolean {
  return (
    row.$type === DAMAGE_TASK ||
    /^RPG\.GameCore\.(?:DamageBy|ApplyDamage|HitDamageSplit)/.test(row.$type)
  );
}

function energyTask(row: Raw): boolean {
  return row.$type === TYPE_PREFIX + 'ModifySPNew' || row.$type === TYPE_PREFIX + 'ModifySP';
}

const increments = [
  ['AddValue', 'points'],
  ['FixedAddValue', 'points'],
  ['AddMaxSPRatio', 'max-energy-ratio'],
  ['FixedAddMaxSPRatio', 'max-energy-ratio']
] as const;

const settings = [
  ['SetValue', 'points'],
  ['SetMaxSPRatio', 'max-energy-ratio']
] as const;

export function normalizedEnergyChange(
  row: Raw,
  target: EnemySkillEnergyTarget,
  resolve: EnergySource['resolve'],
  reasons: Set<ChangeReason> = new Set()
): EnemySkillEnergyChange[] {
  const legacy = row.$type === TYPE_PREFIX + 'ModifySP';
  const fields = [...increments, ...settings].filter(([key]) => row[key] !== undefined);
  const setting = legacy
    ? row.ModifyFunction === 'Set'
    : settings.some(([key]) => row[key] !== undefined);
  if (
    row.AddRatio !== undefined ||
    row.FixedAddRatio !== undefined ||
    (legacy
      ? fields.length !== 0 || (!setting && row.ModifyFunction !== 'Add')
      : fields.length !== 1)
  ) {
    reasons.add('unsupported-operation');
    return [];
  }
  const [key, unit] = legacy ? (['ModifyValue', 'points'] as const) : fields[0];
  const raw = row[key];
  const amount =
    raw && typeof raw === 'object' && 'IsDynamic' in raw ? resolve(raw) : skillDecimal(raw);
  if (amount === undefined) {
    reasons.add('value-unresolved');
    return [];
  }
  const sign = compareDecimals(amount, ZERO);
  if (setting) {
    if (sign < 0 || (unit === 'max-energy-ratio' && compareDecimals(amount, ONE) > 0)) {
      reasons.add('unsupported-operation');
      return [];
    }
    return [{ kind: 'set', target, unit, value: canonicalDecimal(amount) }];
  }
  return sign
    ? [
        {
          kind: sign < 0 ? 'reduction' : 'recovery',
          target,
          unit,
          value: canonicalDecimal(sign < 0 ? multiplyDecimals([amount, NEGATIVE_ONE]) : amount)
        }
      ]
    : [];
}

function append(into: Trace, from: Trace): Trace {
  into.hits.push(...from.hits);
  into.changes.push(...from.changes);
  if (from.mayStop) into.mayStop = true;
  return into;
}

function sweepRows(
  hits: readonly Hit[]
): NonNullable<Extract<EnemySkillHitEnergy, { kind: 'cast' }>['rows']> | undefined {
  const totals = new Map<Target, DecimalString>();
  for (const { target, value } of hits) {
    const previous = totals.get(target);
    totals.set(
      target,
      previous === undefined ? value : canonicalDecimal(addDecimals([previous, value]))
    );
  }
  if (totals.has('left') || totals.has('right')) {
    const center = totals.get('primary');
    if (!center || center !== totals.get('left') || center !== totals.get('right'))
      return undefined;
    totals.delete('primary');
    totals.delete('left');
    totals.delete('right');
    totals.set('each-swept', center);
  }
  // Groups with an overlapping membership would need a per-character identity map.
  if (totals.has('all') && totals.size > 1) return undefined;
  const rows: NonNullable<Extract<EnemySkillHitEnergy, { kind: 'cast' }>['rows']> = [];
  for (const target of ['primary', 'adjacent', 'all', 'each-swept'] as const) {
    const value = totals.get(target);
    if (value && value !== ZERO) rows.push({ target, value });
  }
  return rows;
}

function publishHits(
  hits: readonly Hit[],
  reasons: Set<HitReason>
): EnemySkillHitEnergy | undefined {
  if (reasons.size || !hits.length) return undefined;
  if (hits.some((hit) => hit.target === 'selected')) {
    if (!hits.every((hit) => hit.target === 'selected' && !!hit.stage)) {
      reasons.add('target');
      return undefined;
    }
    const values = new Set(hits.map(({ value }) => value));
    if (values.size === 1) {
      const value = hits[0].value;
      return value === ZERO ? undefined : { kind: 'per-hit', value };
    }
    const initial = [
      ...new Set(hits.filter((hit) => hit.stage === 'initial').map((hit) => hit.value))
    ];
    const subsequent = [
      ...new Set(hits.filter((hit) => hit.stage === 'subsequent').map((hit) => hit.value))
    ];
    if (
      initial.length === 1 &&
      subsequent.length === 1 &&
      initial[0] !== ZERO &&
      subsequent[0] !== ZERO
    )
      return { kind: 'per-hit', initial: initial[0], subsequent: subsequent[0] };
    reasons.add('condition');
    return undefined;
  }
  const rows = sweepRows(hits);
  if (!rows) reasons.add('target');
  return rows?.length ? { kind: 'cast', rows } : undefined;
}

export function resolveEnemySkillEnergy(source: EnergySource): {
  hitEnergy?: EnemySkillHitEnergy;
  energyChanges?: EnemySkillEnergyChange[];
  audit: EnemySkillEnergyAudit;
  selectedLoops: readonly SelectedHitLoop[];
} {
  const hitReasons = new Set<HitReason>();
  const changeReasons = new Set<ChangeReason>();
  const reached = new Set<string>();
  const calls = new Map<EnemyTaskNode, number>();
  const selectedLoops: SelectedHitLoop[] = [];
  const selectedDamage = new WeakSet<Raw>();
  const stack = new Set<EnemyTaskNode>();
  const base = skillDecimal(source.base);
  let ordinaryHit = false;
  let visits = 0;

  const resolve = (raw: unknown, frame: Frame, task: Raw): DecimalString | undefined =>
    frame.localParams && (raw as Raw | undefined)?.IsDynamic
      ? undefined
      : source.resolve(raw, task);

  const field = (raw: unknown, frame: Frame, task: Raw): ResolvedField => {
    if (raw === undefined) return { state: 'missing' };
    const value = resolve(raw, frame, task);
    return value !== undefined && compareDecimals(value, ZERO) >= 0
      ? { state: 'value', value }
      : { state: 'unresolved' };
  };

  const unresolved = (hit: HitReason, change: ChangeReason = 'execution-path'): Trace => {
    hitReasons.add(hit);
    changeReasons.add(change);
    return EMPTY;
  };

  function inspectOpaque(node: EnemyTaskNode, frame: Frame, reason: HitReason): void {
    visitTasks(node, (row) => {
      const alias = taskTarget(row.TargetType, frame);
      if (hitTask(row) && alias !== 'other-side') {
        ordinaryHit ||= regularDamage(row) && alias !== undefined;
        hitReasons.add(reason);
      }
      if (energyTask(row)) changeReasons.add(reason === 'callback' ? 'callback' : 'execution-path');
      if (row.AttackData_SPHitRatio !== undefined) hitReasons.add('damage-data-mutation');
    });
  }

  function hit(row: Raw, frame: Frame): Trace {
    const target = taskTarget(row.TargetType, frame);
    if (target === 'other-side' || row.AttackProperty?.IsNotHit === true) return EMPTY;
    if (!regularDamage(row)) {
      hitReasons.add(row.OverrideAttacker ? 'other-caster' : 'nonstandard-hit');
      return EMPTY;
    }
    if (!target) {
      hitReasons.add('target');
      return EMPTY;
    }
    ordinaryHit = true;
    if (target === 'selected') selectedDamage.add(row);
    const ratio = field(row.AttackProperty.SPHitRatio, frame, row);
    const split = field(row.AttackProperty.HitSplitRatio, frame, row);
    if (ratio.state !== 'value')
      hitReasons.add(ratio.state === 'missing' ? 'ratio-missing' : 'ratio-unresolved');
    if (split.state === 'unresolved') hitReasons.add('split-unresolved');
    if (source.base !== undefined && (base === undefined || compareDecimals(base, ZERO) < 0))
      hitReasons.add('base-unresolved');
    if (ratio.state !== 'value' || split.state === 'unresolved') return EMPTY;
    return {
      hits: [
        {
          target,
          usedDefaultBase: source.base === undefined,
          value: canonicalDecimal(
            multiplyDecimals([
              base ?? ZERO,
              ratio.value,
              split.state === 'value' ? split.value : ONE
            ])
          )
        }
      ],
      changes: []
    };
  }

  function runList(list: EnemyTaskNode | undefined, frame: Frame, ability: EnemyTaskNode): Trace {
    const trace: Trace = { hits: [], changes: [] };
    let stopped = false;
    for (const [, task] of list?.children ?? []) {
      if (stopped) {
        inspectOpaque(task, frame, 'execution-path');
        continue;
      }
      const outcome = runTask(task, frame, ability);
      append(trace, outcome);
      stopped = !!outcome.mayStop;
    }
    return trace;
  }

  function alternatives(first: Trace, second: Trace, selectionMayMiss = false): Trace {
    const sameHits = JSON.stringify(first.hits) === JSON.stringify(second.hits);
    const sameChanges = JSON.stringify(first.changes) === JSON.stringify(second.changes);
    const selectionHit = [first.hits, second.hits].find(
      (hits) => hits.length === 1 && hits[0].target === 'selected'
    );
    const hits = sameHits
      ? first.hits
      : selectionMayMiss && selectionHit && (!first.hits.length || !second.hits.length)
        ? selectionHit
        : undefined;
    if (!hits) hitReasons.add('condition');
    if (!sameChanges) changeReasons.add('condition');
    return {
      hits: hits ?? [],
      changes: sameChanges ? first.changes : [],
      mayStop: first.mayStop || second.mayStop
    };
  }

  function runAbility(name: string, next: Frame, edge?: Raw): Trace {
    const raw = source.abilities.get(name);
    if (!raw) return unresolved('execution-path');
    const node = abilityTaskTree(raw);
    reached.add(name);
    if (stack.has(node)) return unresolved('execution-path');
    if (edge && targetAlias(edge.TargetType) !== 'Caster') {
      inspectOpaque(node, next, 'other-caster');
      return EMPTY;
    }
    const inherited = edge?.AbilityInherentTargetType;
    const declaredTarget = primaryTarget(raw.TargetInfo?.TargetType);
    const frame = {
      primary:
        declaredTarget ?? (inherited === undefined ? next.primary : taskTarget(inherited, next)),
      localParams: next.localParams || !!edge?.DynamicValues || !!raw.DynamicValues
    };
    stack.add(node);
    calls.set(node, (calls.get(node) ?? 0) + 1);
    if (!frame.localParams) source.prepareAbility?.(raw);
    const trace = runList(childTask(node, 'OnStart'), frame, node);
    for (const [key, child] of node.children)
      if (
        key !== 'OnStart' &&
        key !== 'TaskListTemplate' &&
        key !== 'Modifiers' &&
        key.startsWith('On')
      )
        inspectOpaque(child, frame, 'callback');
    stack.delete(node);
    // A timeline ending inside a callee does not end its caller's task list.
    return { hits: trace.hits, changes: trace.changes };
  }

  function runTemplate(name: string, row: Raw, frame: Frame, ability: EnemyTaskNode): Trace {
    const candidates = childTask(ability, 'TaskListTemplate')?.children.filter(
      ([key, child]) => key === name || stringValue(child.row?.Name) === name
    );
    if (candidates?.length !== 1) return unresolved('execution-path');
    const template = candidates[0][1];
    if (stack.has(template)) return unresolved('execution-path');
    stack.add(template);
    const trace = runList(
      childTask(template, 'TaskList') ?? (!template.row ? template : undefined),
      {
        ...frame,
        selected:
          row.ParamTarget === undefined ? frame.selected : taskTarget(row.ParamTarget, frame),
        localParams: frame.localParams || !!row.DynamicValues || !!template.row?.DynamicValues
      },
      ability
    );
    stack.delete(template);
    return trace;
  }

  function runLoop(task: EnemyTaskNode, row: Raw, frame: Frame, ability: EnemyTaskNode): Trace {
    const count = resolve(row.MaxLoopCount, frame, row) ?? skillDecimal(row.MaxLoopCount);
    const times = count === undefined ? undefined : canonicalDecimal(count);
    if (times === ZERO) return EMPTY;
    const body = childTask(task, 'TaskList');
    const trace = runList(body, frame, ability);
    const fixedShape = Object.keys(row).every((key) =>
      ['$type', 'MaxLoopCount', 'TaskList'].includes(key)
    );
    let unsafeIteration = !fixedShape;
    const damageTasks: Raw[] = [];
    if (body)
      visitTasks(body, (entry) => {
        if (/(?:BreakLoop|LoopCondition|StopTimeline|AbortAbility|ForceKill)$/.test(entry.$type))
          unsafeIteration = true;
        if (selectedDamage.has(entry)) damageTasks.push(entry);
      });
    if (
      damageTasks.length &&
      !unsafeIteration &&
      !trace.mayStop &&
      !frame.localParams &&
      body?.children.length === 1 &&
      body.children[0][1].row?.$type === TYPE_PREFIX + 'Retarget'
    )
      selectedLoops.push({ ability, loop: task, damageTasks });
    if (trace.hits.length === 1 && trace.hits[0].target === 'selected' && fixedShape) {
      if (trace.changes.length) changeReasons.add('loop-count');
      return {
        hits: [{ ...trace.hits[0], stage: times === ONE ? 'initial' : 'subsequent' }],
        changes: []
      };
    }
    if (
      unsafeIteration ||
      trace.mayStop ||
      !times ||
      !/^[1-9]\d*$/.test(times) ||
      body?.hasRetarget
    ) {
      if (trace.hits.length) hitReasons.add('loop-count');
      if (trace.changes.length) changeReasons.add('loop-count');
      return EMPTY;
    }
    if (trace.changes.length && BigInt(times) > BigInt(MAX_TASK_VISITS))
      changeReasons.add('loop-count');
    return {
      hits: trace.hits.map((entry) => ({
        ...entry,
        value: canonicalDecimal(multiplyDecimals([entry.value, times]))
      })),
      changes:
        trace.changes.length && BigInt(times) <= BigInt(MAX_TASK_VISITS)
          ? Array.from({ length: Number(times) }, () => trace.changes).flat()
          : []
    };
  }

  function runTask(task: EnemyTaskNode, frame: Frame, ability: EnemyTaskNode): Trace {
    if (++visits > MAX_TASK_VISITS) return unresolved('execution-path');
    const row = task.row;
    const kind = row?.$type?.startsWith(TYPE_PREFIX)
      ? row.$type.slice(TYPE_PREFIX.length)
      : undefined;
    if (!row || !kind) {
      inspectOpaque(task, frame, 'execution-path');
      return EMPTY;
    }
    if (/^(?:BreakLoop|StopTimeline|AbortAbility|ForceKill|SkillPerformFinish)$/.test(kind))
      return { hits: [], changes: [], mayStop: true };
    if (hitTask(row)) return hit(row, frame);
    if (energyTask(row)) {
      const target = taskTarget(row.TargetType, frame);
      if (target !== 'primary' && target !== 'adjacent' && target !== 'all') {
        if (row.ModifyFunction === 'Set' || row.SetValue !== undefined)
          changeReasons.add('set-points');
        if (row.SetMaxSPRatio !== undefined) changeReasons.add('set-max-energy-ratio');
        changeReasons.add('target');
        return EMPTY;
      }
      return {
        hits: [],
        changes: normalizedEnergyChange(
          row,
          target,
          (value) => resolve(value, frame, row),
          changeReasons
        )
      };
    }
    if (kind === 'TriggerAbility' || kind === 'TurnInsertAbility') {
      const name = stringValue(row.AbilityName);
      if (kind === 'TurnInsertAbility') {
        // Inserted turns have their own binding and do not contribute to this cast.
        return EMPTY;
      }
      return name ? runAbility(name, frame, row) : unresolved('execution-path');
    }
    if (kind === 'IncludeTaskListTemplate') {
      const name = stringValue(row.Name);
      return name ? runTemplate(name, row, frame, ability) : unresolved('execution-path');
    }
    if (kind === 'IncludeGlobalTaskListTemplate' || kind === 'TriggerParallelTaskListTemplate')
      return unresolved('execution-path');
    if (kind === 'LoopExecuteTaskList') return runLoop(task, row, frame, ability);
    if (kind === 'Retarget') {
      const alias = targetAlias(row.TargetType) ?? '';
      const one = resolve(row.MaxNumber, frame, row) ?? skillDecimal(row.MaxNumber);
      const randomPlayer =
        (wholePlayerSide.has(alias) || playerSingle.has(alias)) &&
        row.ByRandom === true &&
        one !== undefined &&
        compareDecimals(one, ONE) === 0;
      const selected = randomPlayer ? 'selected' : undefined;
      const taskList = runList(childTask(task, 'TaskList'), { ...frame, selected }, ability);
      if (!randomPlayer && taskList.hits.length) hitReasons.add('target');
      if (childTask(task, 'SuccessTaskList')) {
        inspectOpaque(task, frame, 'condition');
        return EMPTY;
      }
      return alternatives(
        taskList,
        runList(childTask(task, 'FailedTaskList'), frame, ability),
        randomPlayer
      );
    }
    if (kind === 'PredicateTaskList') {
      const choice = frame.localParams ? undefined : source.choose?.(row);
      if (choice !== undefined)
        return runList(
          childTask(task, choice ? 'SuccessTaskList' : 'FailedTaskList'),
          frame,
          ability
        );
      return alternatives(
        runList(childTask(task, 'SuccessTaskList'), frame, ability),
        runList(childTask(task, 'FailedTaskList'), frame, ability),
        frame.selected === 'selected'
      );
    }
    if (kind === 'AddModifier' || kind === 'TriggerModifierCustomEvent') {
      const name = modifierName(row);
      const binding =
        name && ability.row && lookupEnemyModifier(source.modifierLookup, ability.row, name);
      if (binding && 'definition' in binding) {
        const definition = binding.definition.raw;
        const events = kind === 'AddModifier' ? ['OnCreate', 'OnStack'] : ['OnCustomEvent'];
        for (const callback of Array.isArray(definition._CallbackList)
          ? definition._CallbackList
          : [])
          if (events.includes(callback.Event))
            inspectOpaque(abilityTaskTree(callback), frame, 'callback');
      }
    }
    if (row.AttackData_SPHitRatio !== undefined) hitReasons.add('damage-data-mutation');
    for (const [key, child] of task.children)
      inspectOpaque(
        child,
        frame,
        key.startsWith('On') || /Projectile|Modifier/.test(kind) ? 'callback' : 'execution-path'
      );
    return EMPTY;
  }

  const initialFrame = { primary: primaryTarget(source.target), localParams: false };
  const entry = source.entry ?? (source.declared.size === 1 ? [...source.declared][0] : undefined);
  const trace = entry ? runAbility(entry, initialFrame) : unresolved('binding');
  for (const name of source.declared) {
    if (reached.has(name)) continue;
    const raw = source.abilities.get(name);
    if (raw) inspectOpaque(abilityTaskTree(raw), initialFrame, 'execution-path');
  }

  const hitEnergy = publishHits(trace.hits, hitReasons);
  const hitStatus = hitEnergy
    ? hitEnergy.kind === 'cast'
      ? 'complete'
      : 'per-hit'
    : hitReasons.size
      ? 'unresolved'
      : trace.hits.length
        ? trace.hits.some(({ usedDefaultBase }) => usedDefaultBase)
          ? 'zero-derived'
          : 'zero-explicit'
        : 'no-effect';
  return {
    ...(hitEnergy ? { hitEnergy } : {}),
    ...(trace.changes.length ? { energyChanges: trace.changes } : {}),
    selectedLoops: selectedLoops.filter(({ ability }) => calls.get(ability) === 1),
    audit: {
      ordinaryHit,
      hitStatus,
      hitReasons: [...hitReasons],
      changeReasons: [...changeReasons]
    }
  };
}
