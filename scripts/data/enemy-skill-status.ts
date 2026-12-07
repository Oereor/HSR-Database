import { dotTrigger, selectedDotFilter } from './enemy-skill-dot-trigger.js';
import { resourceCandidateKey } from '../../src/lib/domain/enemy-skill-resource.js';
import { selectedDamageMultiplier } from './enemy-skill-damage.js';
import { isElementType, normalizeElementType } from '../../src/lib/domain/elements.js';
import type { DecimalString } from '../../src/lib/domain/endgame.js';
import type {
  EnemySkillResourceFact,
  EnemyStatusEffect,
  EnemyStatusPeriodicDamage,
  EnemyStatusProperty,
  EnemyStatusTarget
} from '../../src/lib/domain/types.js';
import { canonicalDecimal, compareDecimals, decimalEquals, parseDecimal } from './decimal.js';
import {
  bindModifierArguments,
  lookupEnemyModifier,
  modifierName,
  modifierPresence,
  type ModifierDefinition,
  type ModifierArgumentReader,
  type ModifierLookup
} from './enemy-skill-modifiers.js';
import { analyzeEnemyStaticValues, type EnemyStaticValues } from './enemy-skill-static.js';
import {
  abilityTaskTree,
  asTaskRecord,
  DAMAGE_TASK,
  visitTasks,
  childTask,
  targetAlias,
  type EnemyTaskNode,
  type EnemyTaskRaw as Raw
} from './enemy-skill-tasks.js';
import {
  fixedResource,
  plainPlayerGroup,
  readEnemyResource,
  resourceOperation,
  resourceAuditOperation,
  type ResourceAudit
} from './enemy-skill-resources.js';
import type { ResourceExpression } from './enemy-skill-resource-expression.js';
import {
  cappedPeriodicDamage,
  externalDotWrites,
  layerProduct,
  periodicDamage
} from './enemy-skill-periodic.js';
import { decodePostfix, dynamicKeyHash, type StaticValueReader } from './static-postfix.js';

type StatusEffect = Omit<EnemyStatusEffect, 'name' | 'conditionName'>;
type Resolve = (raw: unknown) => DecimalString | undefined;
type Diagnose = (reason: string) => void;
type Execution = {
  selected?: EnemyStatusTarget;
  retargeted?: true;
  selectionLimit?: number;
  condition?: StatusEffect['condition'];
  alternative?: string;
  guard?: string;
  phaseTransition?: boolean;
  resourcesOnly?: boolean;
  ambient?: boolean;
  resourceSelected?: EnemyStatusTarget;
  activeProtection?: string;
  dotFilter?: string;
  proofPath?: string;
  viaCall?: true;
  summonRelation?: true;
  resource?: {
    caster?: EnemyStatusTarget;
    owner: EnemyStatusTarget;
    name: string;
    output: EnemySkillResourceFact[];
    event: string;
    trigger?: EnemySkillResourceFact['trigger'];
    summonEvent?: boolean;
    ownedRead: (value: unknown) => boolean;
  };
  absent?: { definition: Raw; alias: string };
};
type StatusCandidate = {
  task: Raw;
  definition: Raw;
  guard?: string;
  effect: Omit<StatusEffect, 'key'>;
};

const PREFIX = 'RPG.GameCore.';
const ZERO = parseDecimal('0');
const ONE = parseDecimal('1');
const CONDITIONAL = { kind: 'conditional' } as const;
const STATUS_TARGETS = new Map<string, EnemyStatusTarget>([
  ['Caster', 'self'],
  ['AbilityTargetEntity', 'primary'],
  ['AbilityTargetAdjoinEntity', 'adjacent'],
  ['AbilityTargetAndAdjoinEntity', 'primary-and-adjacent'],
  ['AllEnemy', 'all'],
  ['AllLightTeam', 'player-team'],
  ['AllDarkTeam', 'enemy-team'],
  ['AllTeamMember', 'enemy-team'],
  ['AllTeammate', 'other-enemies'],
  ['CasterSummonedMinions', 'summons']
]);
function statusTarget(alias: string | undefined, frame: Execution): EnemyStatusTarget | undefined {
  if (alias === 'ParamEntity') return frame.selected;
  const target = STATUS_TARGETS.get(alias ?? '');
  if (
    !frame.retargeted ||
    !target ||
    !['primary', 'adjacent', 'primary-and-adjacent'].includes(target)
  )
    return target;
}

const PROPERTY_CHANNELS: Record<
  string,
  readonly [EnemyStatusProperty['property'], EnemyStatusProperty['unit']]
> = {
  AttackAddedRatio: ['attack', 'ratio'],
  AttackDelta: ['attack', 'points'],
  DefenceAddedRatio: ['defence', 'ratio'],
  DefenceDelta: ['defence', 'points'],
  SpeedAddedRatio: ['speed', 'ratio'],
  SpeedDelta: ['speed', 'points'],
  HPAddedRatio: ['max-hp', 'ratio'],
  HPDelta: ['max-hp', 'points'],
  AllDamageTypeAddedRatio: ['damage-dealt', 'ratio'],
  AllDamageTypeTakenRatio: ['damage-taken', 'ratio'],
  AllDamageReduce: ['damage-reduction', 'ratio'],
  AllDamageTypeResistance: ['resistance', 'ratio'],
  CriticalChanceBase: ['critical-rate', 'ratio'],
  CriticalDamageBase: ['critical-damage', 'ratio'],
  StatusResistanceBase: ['effect-resistance', 'ratio']
};

function taskKind(row: Raw) {
  return typeof row.$type === 'string' && row.$type.startsWith(PREFIX)
    ? row.$type.slice(PREFIX.length)
    : '';
}

function int(value: unknown): number | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  if (!/^[1-9]\d*(?:\.0+)?$/.test(String(value))) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : undefined;
}

function propertyChannel(name: string) {
  const channel = Object.hasOwn(PROPERTY_CHANNELS, name) && PROPERTY_CHANNELS[name];
  if (channel) return { property: channel[0], unit: channel[1] };
  if (typeof name !== 'string' || !name.endsWith('ResistanceDelta')) return undefined;
  const element = normalizeElementType(name.slice(0, -'ResistanceDelta'.length));
  if (isElementType(element)) return { property: 'resistance', unit: 'ratio', element } as const;
}

function layerWrite(row: Raw | undefined, resolve: Resolve): number | undefined {
  if (
    !row ||
    taskKind(row) !== 'SetDynamicValueByModifierValue' ||
    targetAlias(row.ReadTargetType) !== 'ModifierOwnerEntity' ||
    row.ValueType !== 'Layer' ||
    row.TargetType !== undefined ||
    row.ContextScope !== undefined ||
    typeof row.DynamicKey !== 'string' ||
    !/^[\x20-\x7e]+$/.test(row.DynamicKey)
  )
    return undefined;
  const multiplier = resolve(row.Multiplier);
  if (multiplier !== undefined && decimalEquals(multiplier, ONE))
    return dynamicKeyHash(row.DynamicKey);
}

function initialLifetimeMutation(row: Raw, name: string) {
  const kind = taskKind(row);
  if (kind === 'Remodifier' || kind === 'InfectModifier') return true;
  if (kind !== 'SetModifierValue') return false;
  const valueType = row.ValueType ?? row.ModifierValueType;
  return (
    (valueType === undefined || valueType === 'LifeTime') &&
    (modifierName(row) === undefined || modifierName(row) === name)
  );
}

function initializationWrites(
  node: EnemyTaskNode,
  name: string,
  currentTarget: string | undefined,
  visit: (count?: number) => boolean,
  depth = 0
): boolean {
  if (depth >= 32 || !visit()) return true;
  if (
    node.row &&
    initialLifetimeMutation(node.row, name) &&
    [undefined, currentTarget, 'ParamEntity'].includes(targetAlias(node.row.TargetType))
  )
    return true;
  return node.children.some(
    ([key, child]) =>
      !['Modifiers', 'GlobalModifiers', '_CallbackList'].includes(key) &&
      initializationWrites(child, name, currentTarget, visit, depth + 1)
  );
}

function duration(
  task: Raw,
  definition: Raw,
  resolve: Resolve,
  readDefinition: Resolve,
  initialMutation: boolean,
  diagnostic: Diagnose
): StatusEffect['duration'] {
  const explicit = Object.hasOwn(task, 'LifeTime');
  const raw = explicit ? task.LifeTime : definition.LifeTime;
  if (raw === undefined) return undefined;
  const time = typeof raw === 'object' ? (explicit ? resolve : readDefinition)(raw) : raw;
  const turns = int(time);
  const moment = task.LifeStepMoment ?? definition.LifeStepMoment;
  if (!turns) diagnostic('modifier-duration-value');
  else if (
    initialMutation ||
    task.TickInterval !== undefined ||
    definition.TickInterval !== undefined ||
    !['ModifierPhase1End', 'ActionPhaseEnd', 'TurnEnd'].includes(moment)
  )
    diagnostic(initialMutation ? 'modifier-duration-initial-write' : 'modifier-duration-clock');
  else return { turns };
  return undefined;
}

function staticallyKnownLayer(
  task: Raw,
  definition: Raw,
  key: 'MaxLayer' | 'LayerAddWhenStack',
  resolve: Resolve,
  readDefinition: Resolve,
  diagnostic?: Diagnose
) {
  const read = (value: unknown, evaluate: Resolve) =>
    int(typeof value === 'object' ? evaluate(value) : value);
  const base = read(definition[key], readDefinition);
  if (!Object.hasOwn(task, key)) return base;
  const explicit = read(task[key], resolve);
  if (Object.hasOwn(definition, key) && explicit !== base) {
    diagnostic?.(
      'modifier-layer-limit-conflict:' + (base ?? 'unknown') + ':' + (explicit ?? 'unknown')
    );
    return undefined;
  }
  return explicit;
}

function distinct<T>(items: T[]): T[] {
  return [...new Map(items.map((item) => [JSON.stringify(item), item])).values()];
}

function readInstance(
  task: Raw,
  name: string,
  binding: ModifierDefinition,
  resolve: Resolve,
  parameters: ModifierArgumentReader<DecimalString>,
  externalWrites: () => ReadonlySet<number | undefined>,
  statusId: string | undefined,
  initializationWrite: boolean,
  startsAbsent: boolean,
  visit: (count?: number) => boolean,
  diagnostic: Diagnose
) {
  const definition = binding.raw;
  const callbacks = Array.isArray(definition._CallbackList) ? definition._CallbackList : [];
  const scalar = analyzeEnemyStaticValues([], parameters);
  const max = staticallyKnownLayer(
    task,
    definition,
    'MaxLayer',
    resolve,
    scalar.resolve,
    diagnostic
  );
  const perStack = staticallyKnownLayer(
    task,
    definition,
    'LayerAddWhenStack',
    resolve,
    scalar.resolve
  );
  const properties: EnemyStatusProperty[] = [];
  const ticks: EnemyStatusPeriodicDamage[] = [];
  let periodicOwner = false;
  const active = callbacks.filter(({ Event }: Raw) =>
    ['OnCreate', 'OnStack', 'OnPhase1'].includes(Event)
  );
  let initialMutation = initializationWrite;
  let stackLayer: number | undefined;
  const stacked = active.filter(({ Event }: Raw) => Event === 'OnStack');
  if (stacked.length === 1 && stacked[0].CallbackConfig?.length === 1)
    stackLayer = layerWrite(stacked[0].CallbackConfig[0], scalar.resolve);
  const snapshotApplier =
    definition.UseSnapshotEntity === true &&
    !task.InheritCaster &&
    !task.AdditionConfig?.InheritCaster &&
    !task.AsSubModifier;
  for (const callback of active) {
    const list = childTask(abilityTaskTree(callback), 'CallbackConfig');
    if (!list) continue;
    if (
      (callback.Event === 'OnCreate' || callback.Event === 'OnStack') &&
      initializationWrites(list, name, 'ModifierOwnerEntity', visit)
    )
      initialMutation = true;
    if (callback.Predicate !== undefined || !visit(list.children.length)) continue;
    const values = analyzeEnemyStaticValues([], parameters, { diagnostic });
    values.includeCallback(list, {});
    for (const [i, [, node]] of list.children.entries()) {
      const row = node.row;
      if (!row) continue;
      const read = (value: unknown, symbol?: number) => values.resolve(value, row, symbol);
      const previous = list.children[i - 1]?.[1].row;
      const localLayer = layerWrite(previous, (value) => values.resolve(value, previous));
      const symbol =
        localLayer ??
        (i === 0 ||
        !list.children
          .slice(0, i)
          .some(([, child]) => /DynamicValue|Modifier/.test(taskKind(child.row ?? {})))
          ? stackLayer
          : undefined);
      const freeSymbol =
        symbol !== undefined && parameters(symbol) === undefined ? symbol : undefined;
      if (
        (callback.Event === 'OnCreate' || callback.Event === 'OnStack') &&
        taskKind(row) === 'StackProperty' &&
        targetAlias(row.TargetType) === 'ModifierOwnerEntity'
      ) {
        const channel = propertyChannel(row.Property);
        if (!channel) continue;
        const layer =
          freeSymbol !== undefined && layerProduct(row.PropertyValue, freeSymbol)
            ? freeSymbol
            : undefined;
        const value = read(row.PropertyValue, layer);
        if (value !== undefined && !decimalEquals(value, ZERO))
          properties.push({
            ...channel,
            value: canonicalDecimal(value),
            granularity: layer === undefined ? 'status' : 'per-layer'
          });
        else if (value === undefined) diagnostic('modifier-property-unknown');
      }
      if (
        callback.Event === 'OnPhase1' &&
        snapshotApplier &&
        definition.LifeStepMoment === 'ModifierPhase1End' &&
        definition.TickInterval === undefined &&
        task.TickInterval === undefined
      ) {
        const capped = cappedPeriodicDamage(
          row,
          list.children.slice(0, i).flatMap(([, prior]) => (prior.row ? [prior.row] : [])),
          freeSymbol ??
            (stackLayer !== undefined && parameters(stackLayer) === undefined
              ? stackLayer
              : undefined),
          max,
          (hash) => values.hashAt(hash, row)
        );
        if (capped) diagnostic('modifier-periodic-proven-cap');
        const tick =
          capped ??
          periodicDamage(
            row,
            read,
            freeSymbol,
            max,
            definition,
            parameters,
            externalWrites,
            diagnostic,
            () => {
              periodicOwner = true;
            }
          );
        if (tick) {
          periodicOwner = true;
          ticks.push(tick);
        }
      }
    }
  }
  // Visible status metadata or an independently established effect gives a duration/layer count an owner.
  const kind =
    definition.BehaviorFlagList?.includes('Charm') &&
    definition.UIConfig?.IsShowInAvatarPanel === true
      ? ('mind-control' as const)
      : undefined;
  if (!statusId && !properties.length && !periodicOwner && !kind) return undefined;
  const time = duration(task, definition, resolve, scalar.resolve, initialMutation, diagnostic);
  const count = typeof task.Count === 'object' ? resolve(task.Count) : task.Count;
  const initial = startsAbsent && max !== undefined && max > 1 ? int(count) : undefined;
  const layers = {
    ...(initial !== undefined && max !== undefined && initial <= max ? { initial } : {}),
    ...(max !== undefined && (max > 1 || periodicOwner) ? { max } : {}),
    ...(perStack !== undefined &&
    (max === undefined || max > 1) &&
    (properties.length || periodicOwner)
      ? { perStack }
      : {})
  };
  return {
    ...(kind ? { kind } : {}),
    ...(properties.length ? { properties: distinct(properties) } : {}),
    ...(time ? { duration: time } : {}),
    ...(ticks.length ? { periodicDamage: distinct(ticks) } : {}),
    ...(Object.keys(layers).length ? { layers } : {})
  };
}

interface ResourceOptions {
  skillValues: StaticValueReader;
  primary?: string;
  stanceBase?: DecimalString;
  audit?: ResourceAudit;
  ambient: ReadonlySet<Raw>;
  extraRoots: readonly Raw[];
  dotFilters?: ReadonlySet<string>;
}

const RESOURCE_CALLBACKS: Record<string, EnemySkillResourceFact['trigger']> = {
  OnCreate: 'on-apply',
  OnStack: 'on-stack',
  OnPhase1: 'per-turn',
  OnDestroy: 'on-expire',
  OnBeforeBeingHitAll: 'when-hit',
  OnAfterBeingAttacked: 'when-hit',
  OnAfterBeingAttackedEnd: 'when-hit'
};

export function collectEnemyStatusEffects(
  abilities: readonly EnemyTaskNode[],
  values: EnemyStaticValues,
  lookup: ModifierLookup | undefined,
  statuses: ReadonlyMap<string, string>,
  mounted: ReadonlyMap<string, Raw> | undefined,
  diagnostic: Diagnose = () => {},
  options?: ResourceOptions
): { statuses: StatusCandidate[]; resources: EnemySkillResourceFact[] } {
  const result: StatusCandidate[] = [];
  const resources: EnemySkillResourceFact[] = [];
  const enemyPrimary = ['FriendSelect', 'Caster', 'Self', 'AllDarkTeam', 'AllTeammate'].includes(
    options?.primary ?? ''
  );
  const playerPrimary = ['EnemySelect', 'TauntOrRandomEnemy', 'RandomEnemy'].includes(
    options?.primary ?? ''
  );
  const callbackStack = new Set<Raw>();
  type ResourceWitness = { task: Raw; path?: string };
  type ListenerApplication = {
    definition: Raw;
    arguments: string;
    target: 'self' | 'summons';
    facts: EnemySkillResourceFact[];
  };
  const operationWitnesses = new WeakMap<EnemySkillResourceFact, ResourceWitness>();
  const calledResources = new WeakMap<Raw, Set<string>>();
  const directResourceOrigins = new WeakMap<EnemySkillResourceFact, { task: Raw; key: string }>();
  const predicateIds = new WeakMap<Raw, number>();
  const listenerApplications = new WeakMap<EnemySkillResourceFact[], ListenerApplication[]>();
  let predicateCount = 0;
  let sharedOperation = 0;
  let equivalentApplication = 0;
  let alternativeResource = 0;

  function appendResource(fact: EnemySkillResourceFact, task: Raw, frame: Execution) {
    operationWitnesses.set(fact, { task, path: frame.proofPath });
    if (!frame.resource) {
      const key = JSON.stringify(fact);
      if (frame.viaCall) {
        const known = calledResources.get(task) ?? new Set<string>();
        known.add(key);
        calledResources.set(task, known);
      } else {
        directResourceOrigins.set(fact, { task, key });
      }
    }
    (frame.resource?.output ?? resources).push(fact);
  }

  function markSharedOperations(output: EnemySkillResourceFact[]) {
    const applications = listenerApplications.get(output) ?? [];
    for (const self of applications.filter(({ target }) => target === 'self')) {
      const matching = applications.filter(
        (candidate) =>
          candidate.definition === self.definition && candidate.arguments === self.arguments
      );
      if (matching.length !== 2) continue;
      const summons = matching.find((candidate) => candidate.target === 'summons');
      if (!summons || self.facts.length !== summons.facts.length) continue;
      for (const [index, fact] of self.facts.entries()) {
        const other = summons.facts[index];
        const sameTask = operationWitnesses.get(fact);
        const otherTask = operationWitnesses.get(other);
        if (
          !sameTask ||
          sameTask.task !== otherTask?.task ||
          sameTask.path !== otherTask.path ||
          fact.target !== 'self' ||
          other.target !== 'summons' ||
          JSON.stringify(fact) !== JSON.stringify({ ...other, target: 'self' })
        )
          continue;
        fact.sharedOperation = other.sharedOperation = ++sharedOperation;
      }
    }
  }

  function recordListenerApplication(
    task: Raw,
    definition: Raw,
    alias: string | undefined,
    target: EnemyStatusTarget,
    facts: EnemySkillResourceFact[],
    frame: Execution,
    read: (value: unknown) => ResourceExpression | undefined
  ) {
    const owner = frame.resource;
    if (
      !owner ||
      !facts.length ||
      owner.owner !== 'self' ||
      owner.caster !== 'self' ||
      frame.retargeted ||
      !(
        (owner.event === 'OnCreate' &&
          !frame.guard &&
          alias === 'ModifierOwnerEntity' &&
          target === 'self') ||
        (owner.summonEvent &&
          frame.summonRelation &&
          alias === 'ParamEntity' &&
          target === 'summons')
      )
    )
      return;
    // Keep all non-target application options, including inheritance and polarity.
    const fields = Object.fromEntries(Object.entries(task).filter(([key]) => key !== 'TargetType'));
    const bindings = Object.entries(asTaskRecord(task.DynamicValues) ?? {}).map(
      ([name, value]) => [name, read(value)] as const
    );
    if (bindings.some(([, value]) => value === undefined)) return;
    const applications = listenerApplications.get(owner.output) ?? [];
    applications.push({ definition, target, arguments: JSON.stringify([fields, bindings]), facts });
    listenerApplications.set(owner.output, applications);
  }

  let dotWrites: ReadonlySet<number | undefined> | undefined;
  const allDotWrites = () =>
    (dotWrites ??= externalDotWrites(
      [
        ...abilities.flatMap(({ row }) => (row ? [row] : [])),
        ...(options?.extraRoots ?? []),
        ...(mounted?.values() ?? [])
      ],
      (ability, row) => {
        const name = modifierName(row);
        if (!name) return undefined;
        const bound = lookupEnemyModifier(lookup, ability, name);
        return 'definition' in bound ? bound.definition.raw : undefined;
      }
    ));
  const resourceTarget = (
    alias: string | undefined,
    frame: Execution
  ): EnemyStatusTarget | undefined => {
    if (alias === 'ParamEntity' && frame.resourceSelected) return frame.resourceSelected;
    if (frame.resource) {
      if (alias === 'Caster') return frame.resource.caster;
      if (alias === 'ModifierOwnerEntity') return frame.resource.owner;
      if (
        alias === 'AbilityTargetEntity' ||
        alias === 'AbilityTargetAdjoinEntity' ||
        alias === 'AbilityTargetAndAdjoinEntity'
      )
        return undefined;
    }
    if (alias === 'AllLightTeamOnlyAddSPOnceForServant') return 'player-team';
    return statusTarget(alias, frame);
  };
  let visits = 0;
  let choices = 0;
  let guards = 0;
  let limited = false;
  const onStack = new Set<Raw>();
  const visit = (count = 1) => {
    visits += count;
    if (visits <= 4096) return true;
    if (!limited) diagnostic('modifier-traversal-limit');
    limited = true;
    return false;
  };
  function countedProtection(predicate: Raw | undefined): string | undefined {
    if (predicate?.$type === PREFIX + 'ByAnd' && Array.isArray(predicate.PredicateList)) {
      const names = predicate.PredicateList.flatMap((part: Raw) => countedProtection(part) ?? []);
      return names.length === 1 ? names[0] : undefined;
    }
    return predicate?.$type === PREFIX + 'ByCompareModifierValue' &&
      predicate.ValueType === 'Layer' &&
      !predicate.Inverse &&
      targetAlias(predicate.TargetType) === 'ModifierOwnerEntity' &&
      ((predicate.CompareType === 'Greater' &&
        String(predicate.CompareValue?.FixedValue?.Value) === '0') ||
        (predicate.CompareType === 'Equal' &&
          int(predicate.CompareValue?.FixedValue?.Value) === 1)) &&
      predicate.CompareValue?.IsDynamic === false
      ? modifierName(predicate)
      : undefined;
  }

  function protectionConsumption(
    task: Raw,
    name: string,
    definition: Raw,
    target: EnemyStatusTarget,
    frame: Execution,
    read: (raw: unknown) => ResourceExpression | undefined
  ) {
    if (
      !frame.resource ||
      frame.ambient ||
      frame.resource.trigger !== 'when-hit' ||
      frame.activeProtection !== name ||
      !statuses.has(name) ||
      target !== frame.resource.owner ||
      targetAlias(task.TargetType) !== 'ModifierOwnerEntity' ||
      ['Count', 'MaxLayer', 'LayerAddWhenStack', 'DynamicValues'].some((key) =>
        Object.hasOwn(task, key)
      )
    )
      return;
    const change = fixedResource(definition.LayerAddWhenStack, read);
    const count = change?.startsWith('-') ? int(change.slice(1)) : undefined;
    if (!count) return;
    const stack = definition._CallbackList?.find((callback: Raw) => callback.Event === 'OnStack');
    const observesLayers = stack?.CallbackConfig?.some(
      (row: Raw) => taskKind(row) === 'SetDynamicValueByModifierValue' && row.ValueType === 'Layer'
    );
    if (!observesLayers) return;
    options?.audit?.('ProtectionConsumption', 'candidate');
    options?.audit?.('ProtectionConsumption', 'resolved');
    options?.audit?.('ProtectionConsumption', 'published');
    frame.resource.output.push({
      kind: 'protection',
      operation: 'consumption',
      count,
      target,
      trigger: 'when-hit'
    });
  }

  function resourceCallbacks(
    applied: Raw,
    name: string,
    definition: ModifierDefinition,
    ability: Raw,
    target: EnemyStatusTarget,
    read: (value: unknown) => ResourceExpression | undefined,
    frame: Execution,
    depth: number
  ): EnemySkillResourceFact[] {
    if (!options || depth >= 32 || callbackStack.has(definition.raw)) return [];
    const callbacks: Raw[] = Array.isArray(definition.raw._CallbackList)
      ? definition.raw._CallbackList
      : [];
    if (!callbacks.length) return [];
    if (options.audit)
      for (const callback of callbacks) {
        visitTasks(
          abilityTaskTree(callback),
          (row) => {
            const operation = resourceAuditOperation(row);
            if (operation) options.audit?.(operation, 'raw');
          },
          false,
          true
        );
      }
    const bound = bindModifierArguments(definition, applied.DynamicValues, read);
    const ownReads = new Set<number>();
    for (const [key, value] of Object.entries(asTaskRecord(applied.DynamicValues) ?? {}))
      if (frame.resource?.ownedRead(value)) ownReads.add(dynamicKeyHash(key));
    const declarations = asTaskRecord(definition.raw.DynamicValues?.Floats);
    const caster =
      applied.InheritCaster === 'TargetSelf'
        ? target
        : !applied.InheritCaster && !applied.AdditionConfig?.InheritCaster && !applied.AsSubModifier
          ? frame.resource
            ? frame.resource.caster
            : 'self'
          : undefined;
    const external = (hash: number) =>
      caster === 'self' && !Object.hasOwn(declarations ?? {}, String(hash))
        ? options.skillValues(hash)
        : undefined;
    const scalar: StaticValueReader = (hash) => {
      const local = bound(hash);
      if (!local) return external(hash);
      if ('reason' in local) return local;
      if ('fixed' in local && !local.scaling) return local.fixed;
      return { reason: 'symbolic-modifier-argument', hash };
    };
    const ownedRead = (value: unknown) => {
      const record = asTaskRecord(value);
      if (record?.IsDynamic !== true) return false;
      const decoded = decodePostfix(record.PostfixExpr);
      return (
        'instructions' in decoded &&
        decoded.instructions.some(
          (instruction) =>
            instruction.kind === 'read' &&
            (ownReads.has(instruction.hash) || typeof external(instruction.hash) === 'string')
        )
      );
    };
    const output: EnemySkillResourceFact[] = [];
    callbackStack.add(definition.raw);
    for (const callback of callbacks) {
      const trigger = RESOURCE_CALLBACKS[callback.Event];
      const summonEvent = callback.Event === 'OnListenCharacterCreate';
      if ((!trigger && !summonEvent) || callback.Predicate !== undefined) continue;
      if (
        trigger === 'per-turn' &&
        (definition.raw.LifeStepMoment !== 'ModifierPhase1End' ||
          definition.raw.TickInterval !== undefined ||
          applied.TickInterval !== undefined)
      )
        continue;
      const list = childTask(abilityTaskTree(callback), 'CallbackConfig');
      if (!list) continue;
      const scoped = analyzeEnemyStaticValues([], scalar, {
        modifierLookup: lookup,
        resourceBase(hash) {
          const argument = bound(hash);
          return argument && !('reason' in argument) ? argument : undefined;
        }
      });
      scoped.includeCallback(list, ability);
      walk(
        list,
        ability,
        {
          condition: frame.condition,
          ambient: frame.ambient,
          ...(frame.phaseTransition ? { phaseTransition: true } : {}),
          resource: {
            caster,
            owner: target,
            name,
            output,
            event: callback.Event,
            trigger,
            summonEvent,
            ownedRead
          }
        },
        depth + 1,
        scoped
      );
      if (
        !frame.ambient &&
        callback.Event === 'OnAfterBeingAttacked' &&
        definition.raw.UseSnapshotEntity === true &&
        definition.raw.BehaviorFlagList?.includes('BlockDamageExcludeDot')
      ) {
        options.audit?.('BlockDamage', 'candidate');
        const check = list.children.find(
          ([, node]) => node.row?.Predicate?.$type === PREFIX + 'ByIsTriggeredBlockDamage'
        )?.[1];
        const consume = check && childTask(check, 'SuccessTaskList')?.children[0]?.[1].row;
        const count = int(
          typeof definition.raw.Count === 'number'
            ? definition.raw.Count
            : fixedResource(definition.raw.Count, read)
        );
        if (
          targetAlias(check?.row?.Predicate?.TargetType) === 'ModifierOwnerEntity' &&
          consume &&
          taskKind(consume) === 'SetModifierValue' &&
          consume.ModifyFunction === 'Add' &&
          (consume.ModifyValue === undefined ||
            compareDecimals(fixedResource(consume.ModifyValue, read) ?? ZERO, ZERO) < 0) &&
          count !== undefined &&
          count > 0
        ) {
          options.audit?.('BlockDamage', 'resolved');
          options.audit?.('BlockDamage', 'published');
          output.push({ kind: 'protection', operation: 'blocks', target, count });
        }
      }
    }
    callbackStack.delete(definition.raw);
    markSharedOperations(output);
    return output;
  }

  function walk(
    list: EnemyTaskNode | undefined,
    ability: Raw,
    initial: Execution,
    depth: number,
    scoped = values
  ) {
    if (depth >= 32) {
      diagnostic('modifier-depth-limit');
      return;
    }
    const phaseTransition =
      initial.phaseTransition ||
      list?.children.some(([, node]) =>
        ['SetMonsterPhase', 'SetBattlePhase'].includes(taskKind(node.row ?? {}))
      );
    let frame = phaseTransition ? { ...initial, phaseTransition } : initial;
    for (const [index, [, node]] of (list?.children ?? []).entries()) {
      if (!visit()) return;
      const row = node.row;
      if (!row) continue;
      const states = scoped.reachableStatesAt(row);
      if (!states.length) continue;
      const descend = (name: string, next: Execution) =>
        walk(childTask(node, name), ability, next, depth + 1, scoped);
      const operation = options && resourceOperation(row);
      if (options && operation && (!frame.ambient || frame.resource)) {
        const previous = list?.children[index - 1]?.[1].row;
        const layer =
          operation === 'HealHP' &&
          frame.resource?.trigger === 'per-turn' &&
          row.FormulaType === 'HealByBaseValue' &&
          targetAlias(row.TargetType) === 'ModifierOwnerEntity'
            ? layerWrite(previous, (raw) => scoped.resolve(raw, previous))
            : undefined;
        const healingLayer =
          layer !== undefined && layerProduct(row.ModifyValue, layer) ? layer : undefined;
        const candidates = states.map((state) => {
          let owned = !frame.ambient;
          const fact = readEnemyResource(
            row,
            (value) => {
              const layerAmount =
                healingLayer !== undefined && row.ModifyValue === value
                  ? scoped.inState(state, value, healingLayer)
                  : undefined;
              const amount =
                layerAmount !== undefined
                  ? { fixed: layerAmount }
                  : scoped.resourceInState(state, value);
              owned ||= amount !== undefined && frame.resource?.ownedRead(value) === true;
              return amount;
            },
            {
              target: (value) => resourceTarget(targetAlias(value), frame),
              condition: frame.condition,
              trigger: frame.resource?.trigger,
              modifierName: frame.resource?.name,
              healingPerLayer: healingLayer !== undefined,
              allocatedShield: frame.resource?.output.some(
                (fact) => fact.kind === 'shield' && fact.operation === 'initialize'
              ),
              enemyPrimary: !frame.resource && enemyPrimary,
              playerPrimary: !frame.resource && playerPrimary,
              applierIsCaster: !frame.resource || frame.resource.caster === 'self',
              stanceBase: options.stanceBase,
              phaseTransition: frame.phaseTransition
            },
            options.audit
          );
          return owned ? fact : undefined;
        });
        const candidate = candidates[0];
        if (
          candidate &&
          candidates.every((item) => JSON.stringify(item) === JSON.stringify(candidate))
        ) {
          appendResource(candidate, row, frame);
          options.audit?.(resourceAuditOperation(row) ?? operation, 'published');
        }
      }
      if (
        options &&
        frame.resource?.trigger === 'when-hit' &&
        frame.resource.caster === 'self' &&
        row.$type === DAMAGE_TASK &&
        row.AttackProperty?.AttackType === 'TrueDamage' &&
        targetAlias(row.TargetType) === 'ModifierOwnerEntity' &&
        (!frame.ambient || frame.resource.ownedRead(row.AttackProperty.DamagePercentage))
      ) {
        options.audit?.('TriggeredDamage', 'candidate');
        const candidate = selectedDamageMultiplier(row, (value) => scoped.resolve(value, row));
        if (candidate) {
          options.audit?.('TriggeredDamage', 'resolved');
          options.audit?.('TriggeredDamage', 'published');
          appendResource(
            {
              kind: 'triggered-damage',
              ...candidate,
              target: frame.resource.owner,
              trigger: frame.resource.trigger,
              condition: frame.condition ?? CONDITIONAL
            },
            row,
            frame
          );
        }
      }
      if (
        options &&
        !frame.resource &&
        !frame.ambient &&
        row.$type === DAMAGE_TASK &&
        plainPlayerGroup(row.TargetType) &&
        !row.OverrideAttacker &&
        !row.OverrideDamagePropertySource &&
        !row.IsConvert &&
        !row.AttackProperty?.IsNotHit &&
        row.AttackProperty?.FormulaType === undefined &&
        (!row.AttackProperty?.AttackType || row.AttackProperty.AttackType === 'Normal') &&
        row.AttackProperty?.HitSplitRatio === undefined
      ) {
        const candidates = states.map((state) =>
          scoped.resourceInState(state, row.AttackProperty?.DamagePercentage)
        );
        if (candidates.some((candidate) => candidate && 'totalRatio' in candidate)) {
          options.audit?.('SharedDamage', 'candidate');
          // With an unknown arm, the other arm alone does not describe the whole cast.
          for (const candidate of candidates) {
            if (
              !candidate ||
              !('totalRatio' in candidate) ||
              compareDecimals(candidate.totalRatio, ZERO) <= 0
            )
              continue;
            options.audit?.('SharedDamage', 'resolved');
            options.audit?.('SharedDamage', 'published');
            resources.push({
              kind: 'shared-damage',
              totalRatio: candidate.totalRatio,
              target: 'all',
              ...(states.length > 1 || frame.condition ? { condition: CONDITIONAL } : {})
            });
          }
        }
      }
      if (
        options &&
        !frame.ambient &&
        !frame.resource &&
        taskKind(row) === 'TriggerModifierCustomEvent'
      ) {
        const fact = dotTrigger(
          row,
          resourceTarget(targetAlias(row.TargetType), frame),
          frame.dotFilter,
          options.dotFilters,
          (value) => scoped.resolve(value, row)
        );
        if (fact) {
          appendResource(
            { ...fact, ...(frame.condition ? { condition: frame.condition } : {}) },
            row,
            frame
          );
          diagnostic('dot-trigger-published');
        }
      }
      switch (taskKind(row)) {
        case 'AddModifier': {
          const absence = frame.absent;
          // Subsequent instances require a fresh absence check.
          if (absence) frame = { ...frame, absent: undefined };
          const name = modifierName(row);
          if (!name) break;
          const resolved = lookupEnemyModifier(lookup, ability, name);
          if ('reason' in resolved) {
            diagnostic('modifier-definition-' + resolved.reason);
            break;
          }
          diagnostic('modifier-definition-' + resolved.definition.scope);
          const alias = targetAlias(row.TargetType);
          const target =
            frame.resource || frame.resourcesOnly
              ? resourceTarget(alias, frame)
              : statusTarget(alias, frame);
          if (frame.resource) {
            if (target) {
              const seen = new Set<string>();
              for (const state of states) {
                const read = (value: unknown) => scoped.resourceInState(state, value);
                const facts = resourceCallbacks(
                  row,
                  name,
                  resolved.definition,
                  ability,
                  target,
                  read,
                  frame,
                  depth
                );
                const key = JSON.stringify(facts);
                if (seen.has(key)) continue;
                seen.add(key);
                protectionConsumption(row, name, resolved.definition.raw, target, frame, read);
                recordListenerApplication(
                  row,
                  resolved.definition.raw,
                  alias,
                  target,
                  facts,
                  frame,
                  read
                );
                frame.resource.output.push(...facts);
              }
            }
            break;
          }
          const startsAbsent =
            absence?.alias === alias &&
            absence?.definition === resolved.definition.raw &&
            row.InheritCaster === undefined;
          if (!target) {
            diagnostic('modifier-target-unresolved');
            break;
          }
          const localized = statuses.get(name);
          const initialization = childTask(node, 'SuccessTaskList');
          const writesLifetime =
            (initialization !== undefined &&
              initializationWrites(initialization, name, alias, visit)) ||
            (list?.children.slice(index + 1) ?? []).some(([, later]) =>
              initializationWrites(later, name, alias, visit)
            );
          for (const state of states) {
            if (!visit()) return;
            const resolve = (value: unknown) => scoped.inState(state, value);
            const resourceFacts = resourceCallbacks(
              row,
              name,
              resolved.definition,
              ability,
              target,
              (value) => scoped.resourceInState(state, value),
              frame,
              depth
            );
            const params = bindModifierArguments(
              resolved.definition,
              row.DynamicValues,
              resolve,
              diagnostic
            );
            const payload = frame.resourcesOnly
              ? undefined
              : readInstance(
                  row,
                  name,
                  resolved.definition,
                  resolve,
                  params,
                  allDotWrites,
                  localized,
                  writesLifetime,
                  startsAbsent,
                  visit,
                  diagnostic
                );
            if (
              !resourceFacts.length &&
              !(
                payload?.properties ||
                payload?.duration ||
                payload?.periodicDamage ||
                payload?.layers
              )
            )
              continue;
            const chance = row.Chance !== undefined ? resolve(row.Chance) : undefined;
            const candidate: StatusCandidate = {
              task: row,
              definition: resolved.definition.raw,
              guard: frame.guard,
              effect: {
                target,
                ...(localized ? { statusId: localized } : {}),
                ...(frame.selectionLimit && alias === 'ParamEntity'
                  ? { selectionLimit: frame.selectionLimit }
                  : {}),
                ...(frame.condition ? { condition: frame.condition } : {}),
                ...(frame.alternative ? { alternative: frame.alternative } : {}),
                ...(chance !== undefined && compareDecimals(chance, ZERO) >= 0
                  ? { baseChance: canonicalDecimal(chance) }
                  : {}),
                ...payload,
                ...(resourceFacts.length ? { resources: resourceFacts } : {})
              }
            };
            result.push(candidate);
          }
          break;
        }
        case 'PredicateTaskList': {
          const choice = scoped.choose(row);
          const established = modifierPresence(row.Predicate, lookup, ability);
          const presence =
            established ?? modifierPresence(row.Predicate, lookup, ability, statuses);
          const guardId = ++guards;
          let predicateId = predicateIds.get(row);
          if (predicateId === undefined) {
            predicateId = ++predicateCount;
            predicateIds.set(row, predicateId);
          }
          const singleton = (key: string) => {
            const children = childTask(node, key)?.children;
            return children?.length === 1 && taskKind(children[0][1].row ?? {}) === 'AddModifier'
              ? children[0][1].row
              : undefined;
          };
          const successTask = singleton('SuccessTaskList');
          const failureTask = singleton('FailedTaskList');
          const applicationSemantics = (task: Raw) => {
            const fields = { ...task };
            delete fields.ShowUIMessageDelayTime;
            return fields;
          };
          const equivalent =
            !frame.resource &&
            choice === undefined &&
            successTask &&
            failureTask &&
            JSON.stringify(applicationSemantics(successTask)) ===
              JSON.stringify(applicationSemantics(failureTask));
          const before = result.length;
          const resourceOutput = frame.resource?.output ?? resources;
          const firstResource = resourceOutput.length;
          let boundary = firstResource;
          for (const success of [true, false]) {
            if (choice !== undefined && success !== choice) continue;
            const negated = presence ? success === presence.negated : undefined;
            const target =
              presence &&
              (frame.resource || frame.resourcesOnly
                ? resourceTarget(presence.alias, frame)
                : statusTarget(presence.alias, frame));
            // Multi-unit aliases do not establish whether the predicate means any or every unit.
            const checked =
              target === 'self' || target === 'primary' || target === 'selected-players'
                ? target
                : undefined;
            const statusId = presence && statuses.get(presence.name);
            const condition =
              choice !== undefined
                ? frame.condition
                : !frame.condition &&
                    presence &&
                    checked &&
                    statusId &&
                    !presence.casterOnly &&
                    (established || frame.resourcesOnly || frame.resource)
                  ? { kind: 'has-status' as const, target: checked, statusId, negated: negated! }
                  : CONDITIONAL;
            const absent =
              established?.definition && checked && negated
                ? { definition: established.definition.raw, alias: established.alias }
                : choice !== undefined
                  ? frame.absent
                  : undefined;
            const summon =
              frame.resource?.summonEvent &&
              success &&
              row.Predicate?.$type === PREFIX + 'ByHasSummonRelation' &&
              targetAlias(row.Predicate.SummonerType) === 'ModifierOwnerEntity' &&
              targetAlias(row.Predicate.ServantType) === 'ParamEntity' &&
              !row.Predicate.Inverse &&
              Object.keys(row.Predicate).every((key) =>
                ['$type', 'SummonerType', 'ServantType', 'Inverse'].includes(key)
              ) &&
              frame.resource.owner === 'self';
            descend(success ? 'SuccessTaskList' : 'FailedTaskList', {
              ...frame,
              ...(summon ? { resourceSelected: 'summons' as const } : {}),
              summonRelation: summon && !frame.guard ? true : undefined,
              proofPath: (frame.proofPath ?? '') + '/' + predicateId + (success ? 't' : 'f'),
              ...(success && frame.resource
                ? { activeProtection: countedProtection(row.Predicate) ?? frame.activeProtection }
                : {}),
              condition,
              absent,
              guard:
                choice === undefined
                  ? (frame.guard ?? '') + '/' + guardId + (success ? 't' : 'f')
                  : frame.guard
            });
            if (success) boundary = resourceOutput.length;
          }
          const successfulResources = resourceOutput.slice(firstResource, boundary);
          const failedResources = resourceOutput.slice(boundary);
          if (
            choice === undefined &&
            successfulResources.length &&
            JSON.stringify(successfulResources) === JSON.stringify(failedResources)
          ) {
            resourceOutput.splice(boundary);
          } else if (
            choice === undefined &&
            boundary === firstResource + 1 &&
            resourceOutput.length === boundary + 1
          ) {
            const left = resourceOutput[firstResource];
            const right = resourceOutput[boundary];
            if (
              left.condition?.kind === 'conditional' &&
              right.condition?.kind === 'conditional' &&
              !left.alternativeGroup &&
              !right.alternativeGroup &&
              resourceCandidateKey(left) === resourceCandidateKey(right)
            ) {
              left.alternativeGroup = right.alternativeGroup = ++alternativeResource;
            }
          }
          if (equivalent) {
            const copies = result.slice(before);
            if (
              copies.length === 2 &&
              copies[0].definition === copies[1].definition &&
              JSON.stringify(copies[0].effect) === JSON.stringify(copies[1].effect)
            ) {
              const group = ++equivalentApplication;
              for (const { effect } of copies) effect.equivalentApplication = group;
            }
          }
          frame = { ...frame, absent: undefined };
          break;
        }
        case 'Retarget': {
          const alias = targetAlias(row.TargetType);
          const limit = int(scoped.resolve(row.MaxNumber, row));
          const playerPool = alias === 'AllEnemy' || alias === 'AllLightTeam';
          const directTarget =
            !frame.retargeted &&
            !row.ByRandom &&
            row.Predicate === undefined &&
            row.MaxNumber === undefined &&
            ['Caster', 'AbilityTargetEntity', 'AbilityTargetAdjoinEntity'].includes(alias ?? '')
              ? STATUS_TARGETS.get(alias ?? '')
              : undefined;
          const selected = playerPool ? 'selected-players' : directTarget;
          const resourceSelected = playerPool
            ? 'selected-players'
            : statusTarget(alias, frame) === 'enemy-team' ||
                statusTarget(alias, frame) === 'other-enemies'
              ? 'selected-enemies'
              : directTarget;
          const next = {
            ...frame,
            absent: undefined,
            retargeted: true as const,
            selected,
            resourceSelected,
            dotFilter: playerPool ? selectedDotFilter(row) : undefined,
            selectionLimit: selected === 'selected-players' ? limit : undefined
          };
          descend('TaskList', next);
          const guard = (frame.guard ?? '') + '/' + ++guards;
          descend('SuccessTaskList', { ...next, condition: CONDITIONAL, guard: guard + 't' });
          descend('FailedTaskList', {
            ...frame,
            absent: undefined,
            condition: CONDITIONAL,
            guard: guard + 'f'
          });
          frame = { ...frame, absent: undefined };
          break;
        }
        case 'RandomConfig': {
          const alternatives = childTask(node, 'TaskList')?.children ?? [];
          if (alternatives.length > 8) {
            diagnostic('modifier-alternative-limit');
            break;
          }
          const alternative = 'r' + ++choices;
          for (const child of alternatives)
            walk(
              { ...node, children: [child] },
              ability,
              { ...frame, alternative },
              depth + 1,
              scoped
            );
          frame = { ...frame, absent: undefined };
          break;
        }
        case 'TriggerAbility': {
          const name = row.AbilityName?.Value ?? row.AbilityName;
          const called = typeof name === 'string' ? mounted?.get(name) : undefined;
          if (
            called &&
            !frame.resource &&
            !frame.ambient &&
            !onStack.has(called) &&
            targetAlias(row.TargetType) === 'Caster' &&
            !row.DynamicValues &&
            !called.DynamicValues &&
            !row.AbilityInherentTargetType &&
            !called.TargetInfo &&
            !frame.retargeted
          ) {
            onStack.add(called);
            values.includeAbility(called);
            walk(
              childTask(abilityTaskTree(called), 'OnStart'),
              called,
              {
                condition: frame.condition,
                alternative: frame.alternative,
                guard: frame.guard,
                resourcesOnly: frame.resourcesOnly,
                proofPath: frame.proofPath,
                viaCall: true
              },
              depth + 1
            );
            onStack.delete(called);
          }
          frame = { ...frame, absent: undefined };
          break;
        }
        default:
          if (/Modifier|Loop|Ability|Projectile/.test(taskKind(row)))
            frame = { ...frame, absent: undefined };
      }
    }
  }
  for (const ability of abilities) {
    if (!ability.row) continue;
    onStack.add(ability.row);
    const degraded = childTask(ability, 'OnStart')?.hasRetarget;
    for (const key of ['OnStart', 'OnHit', 'OnProjectileHit'])
      walk(
        childTask(ability, key),
        ability.row,
        key !== 'OnStart' && degraded ? { retargeted: true } : {},
        0
      );
    onStack.delete(ability.row);
  }
  if (options) {
    for (const row of options.extraRoots) {
      values.includeAbility(row);
      const root = abilityTaskTree(row);
      if (options.audit)
        visitTasks(
          root,
          (task) => {
            const operation = resourceAuditOperation(task);
            if (operation) options.audit?.(operation, 'raw');
          },
          false,
          true
        );
      for (const callback of ['OnStart', 'OnHit', 'OnProjectileHit'])
        walk(
          childTask(root, callback),
          row,
          {
            resourcesOnly: true,
            ...(callback !== 'OnStart' && childTask(root, 'OnStart')?.hasRetarget
              ? { retargeted: true }
              : {})
          },
          0
        );
    }
    for (const row of options.ambient) {
      values.includeAbility(row);
      walk(
        childTask(abilityTaskTree(row), 'OnStart'),
        row,
        { resourcesOnly: true, ambient: true },
        0
      );
    }
  }
  return {
    statuses: result,
    resources: resources.filter((fact) => {
      const origin = directResourceOrigins.get(fact);
      return !origin || !calledResources.get(origin.task)?.has(origin.key);
    })
  };
}
