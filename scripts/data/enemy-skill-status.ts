import { isElementType, normalizeElementType } from '../../src/lib/domain/elements.js';
import type { DecimalString } from '../../src/lib/domain/endgame.js';
import type {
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
  type ModifierDefinition,
  type ModifierLookup
} from './enemy-skill-modifiers.js';
import { analyzeEnemyStaticValues, type EnemyStaticValues } from './enemy-skill-static.js';
import {
  abilityTaskTree,
  childTask,
  targetAlias,
  type EnemyTaskNode,
  type EnemyTaskRaw as Raw
} from './enemy-skill-tasks.js';
import { decodePostfix, dynamicKeyHash, type StaticValueReader } from './static-postfix.js';

type StatusEffect = Omit<EnemyStatusEffect, 'name'>;
type Resolve = (raw: unknown) => DecimalString | undefined;
type Diagnose = (reason: string) => void;
type Execution = {
  selected?: EnemyStatusTarget;
  retargeted?: true;
  selectionLimit?: number;
  condition?: StatusEffect['condition'];
  alternative?: string;
  absent?: { name: string; alias: string };
};
type StatusCandidate = { task: Raw; definition: Raw; effect: Omit<StatusEffect, 'key'> };

const PREFIX = 'RPG.GameCore.';
const ZERO = parseDecimal('0');
const ONE = parseDecimal('1');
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

function layerProduct(value: Raw | undefined, symbol: number) {
  if (value?.IsDynamic !== true) return false;
  const decoded = decodePostfix(value.PostfixExpr);
  if ('reason' in decoded) return false;
  return (
    decoded.instructions.every(({ kind }) => ['read', 'fixed', 'multiply'].includes(kind)) &&
    decoded.instructions.filter((entry) => entry.kind === 'read' && entry.hash === symbol)
      .length === 1
  );
}

function periodicDamage(
  row: Raw,
  resolve: (value: unknown, symbol?: number) => DecimalString | undefined,
  symbol: number | undefined,
  max: number | undefined,
  diagnostic: Diagnose
): EnemyStatusPeriodicDamage | undefined {
  const data = row.AttackProperty;
  if (
    taskKind(row) !== 'DamageByAttackProperty' ||
    data?.AttackType !== 'DOT' ||
    targetAlias(row.TargetType) !== 'ModifierOwnerEntity'
  )
    return undefined;
  const element = normalizeElementType(data.DamageType?.DamageType);
  if (
    !isElementType(element) ||
    row.OverrideAttacker ||
    row.OverrideDamagePropertySource ||
    data.OverrideDamagePropertySource ||
    data.OverrideAttacker ||
    ![undefined, 'ByAttack'].includes(data.FormulaType) ||
    data.ExtraFormulaType !== undefined ||
    data.FinalFormulaType !== undefined ||
    data.HitSplitRatio !== undefined ||
    data.ExtraDamagePercentage !== undefined ||
    data.BreakDamagePercentage !== undefined ||
    data.DefenceDamagePercentage !== undefined
  ) {
    diagnostic('modifier-periodic-formula');
    return undefined;
  }
  const layer =
    symbol !== undefined && layerProduct(data.DamagePercentage, symbol) ? symbol : undefined;
  const ratio = resolve(data.DamagePercentage, layer);
  if (ratio === undefined || compareDecimals(ratio, ZERO) <= 0) {
    diagnostic('modifier-periodic-ratio');
    return undefined;
  }
  const hasFixed = Object.hasOwn(data, 'DamageValue');
  const fixedLayer =
    layer !== undefined && layerProduct(data.DamageValue, layer) ? layer : undefined;
  const fixed = hasFixed ? resolve(data.DamageValue, fixedLayer) : undefined;
  const compatibleFixed =
    fixed !== undefined &&
    compareDecimals(fixed, ZERO) >= 0 &&
    (decimalEquals(fixed, ZERO) || max === 1 || fixedLayer === layer);
  const completeness = hasFixed && !compatibleFixed ? 'attack-component' : 'complete';
  if (completeness === 'attack-component') diagnostic('modifier-periodic-attack-component');
  return {
    element,
    scaling: 'applier-attack',
    ratio: canonicalDecimal(ratio),
    granularity: layer !== undefined && max !== 1 ? 'per-layer' : 'per-tick',
    completeness,
    ...(compatibleFixed && !decimalEquals(fixed, ZERO) ? { fixed: canonicalDecimal(fixed) } : {})
  };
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
  readDefinition: Resolve
) {
  const read = (value: unknown, evaluate: Resolve) =>
    int(typeof value === 'object' ? evaluate(value) : value);
  const base = read(definition[key], readDefinition);
  if (!Object.hasOwn(task, key)) return base;
  const explicit = read(task[key], resolve);
  if (Object.hasOwn(definition, key) && explicit !== base) return undefined;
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
  parameters: StaticValueReader,
  statusId: string | undefined,
  initializationWrite: boolean,
  startsAbsent: boolean,
  visit: (count?: number) => boolean,
  diagnostic: Diagnose
) {
  const definition = binding.raw;
  const callbacks = Array.isArray(definition._CallbackList) ? definition._CallbackList : [];
  const scalar = analyzeEnemyStaticValues([], parameters);
  const max = staticallyKnownLayer(task, definition, 'MaxLayer', resolve, scalar.resolve);
  const rawDefinitionMax =
    typeof definition.MaxLayer === 'object'
      ? scalar.resolve(definition.MaxLayer)
      : definition.MaxLayer;
  const rawApplicationMax =
    typeof task.MaxLayer === 'object' ? resolve(task.MaxLayer) : task.MaxLayer;
  const definitionMax = int(rawDefinitionMax);
  const applicationMax = int(rawApplicationMax);
  const perStack = staticallyKnownLayer(
    task,
    definition,
    'LayerAddWhenStack',
    resolve,
    scalar.resolve
  );
  const properties: EnemyStatusProperty[] = [];
  const ticks: EnemyStatusPeriodicDamage[] = [];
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
        const tick = periodicDamage(row, read, freeSymbol, max, diagnostic);
        if (tick) ticks.push(tick);
      }
    }
  }
  // Visible status metadata or an independently established effect gives a duration/layer count an owner.
  const kind =
    definition.BehaviorFlagList?.includes('Charm') &&
    definition.UIConfig?.IsShowInAvatarPanel === true
      ? ('mind-control' as const)
      : undefined;
  if (!statusId && !properties.length && !ticks.length && !kind) return undefined;
  const time = duration(task, definition, resolve, scalar.resolve, initialMutation, diagnostic);
  const count = typeof task.Count === 'object' ? resolve(task.Count) : task.Count;
  const initial = startsAbsent && max !== undefined && max > 1 ? int(count) : undefined;
  const layers = {
    ...(initial !== undefined && max !== undefined && initial <= max ? { initial } : {}),
    ...(ticks.length &&
    definitionMax !== undefined &&
    applicationMax !== undefined &&
    definitionMax !== applicationMax
      ? { definitionMax, applicationMax }
      : {}),
    ...(max !== undefined && (max > 1 || ticks.length) ? { max } : {}),
    ...(perStack !== undefined &&
    (max === undefined || max > 1) &&
    (properties.length || ticks.length)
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

export function collectEnemyStatusEffects(
  abilities: readonly EnemyTaskNode[],
  values: EnemyStaticValues,
  lookup: ModifierLookup | undefined,
  statuses: ReadonlyMap<string, string>,
  mounted: ReadonlyMap<string, Raw> | undefined,
  diagnostic: Diagnose = () => {}
): StatusCandidate[] {
  const result: StatusCandidate[] = [];
  let visits = 0;
  let choices = 0;
  let limited = false;
  const onStack = new Set<Raw>();
  const visit = (count = 1) => {
    visits += count;
    if (visits <= 4096) return true;
    if (!limited) diagnostic('modifier-traversal-limit');
    limited = true;
    return false;
  };
  function walk(list: EnemyTaskNode | undefined, ability: Raw, frame: Execution, depth: number) {
    if (depth >= 32) {
      diagnostic('modifier-depth-limit');
      return;
    }
    for (const [index, [, node]] of (list?.children ?? []).entries()) {
      if (!visit()) return;
      const row = node.row;
      if (!row) continue;
      const states = values.reachableStatesAt(row);
      if (!states.length) continue;
      const descend = (name: string, next: Execution) =>
        walk(childTask(node, name), ability, next, depth + 1);
      switch (taskKind(row)) {
        case 'AddModifier': {
          const name = modifierName(row);
          if (!name) break;
          const resolved = lookupEnemyModifier(lookup, ability, name);
          if ('reason' in resolved) {
            diagnostic('modifier-definition-' + resolved.reason);
            break;
          }
          diagnostic('modifier-definition-' + resolved.definition.scope);
          const alias = targetAlias(row.TargetType);
          const target = alias === 'ParamEntity' ? frame.selected : STATUS_TARGETS.get(alias ?? '');
          if (
            !target ||
            (frame.retargeted && ['primary', 'adjacent', 'primary-and-adjacent'].includes(target))
          ) {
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
            const resolve = (value: unknown) => values.inState(state, value);
            const params = bindModifierArguments(
              resolved.definition,
              row.DynamicValues,
              resolve,
              diagnostic
            );
            const payload = readInstance(
              row,
              name,
              resolved.definition,
              resolve,
              params,
              localized,
              writesLifetime,
              frame.absent !== undefined &&
                frame.absent.alias === alias &&
                frame.absent.name === name,
              visit,
              diagnostic
            );
            if (
              !payload ||
              !(payload.properties || payload.duration || payload.periodicDamage || payload.layers)
            )
              continue;
            const chance = row.Chance !== undefined ? resolve(row.Chance) : undefined;
            const candidate: StatusCandidate = {
              task: row,
              definition: resolved.definition.raw,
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
                ...payload
              }
            };
            result.push(candidate);
          }
          break;
        }
        case 'PredicateTaskList': {
          const choice = values.choose(row);
          const predicate = row.Predicate;
          for (const success of [true, false]) {
            if (choice !== undefined && success !== choice) continue;
            const modifier = modifierName(predicate ?? {});
            const binding = modifier && lookupEnemyModifier(lookup, ability, modifier);
            const shock =
              success &&
              !predicate?.Inverse &&
              taskKind(predicate ?? {}) === 'ByIsContainModifier' &&
              targetAlias(predicate.TargetType) === 'AbilityTargetEntity' &&
              modifier === 'MCommon_DOT_Electric' &&
              binding &&
              'definition' in binding &&
              binding.definition.scope === 'common' &&
              !frame.retargeted;
            const condition = shock
              ? 'primary-shocked'
              : (frame.condition ?? (choice === undefined ? 'conditional' : undefined));
            const not = taskKind(predicate ?? {}) === 'ByNot';
            const contains = not ? predicate.Predicate : predicate;
            const checkedAlias = targetAlias(contains?.TargetType);
            const checkedName = modifierName(contains ?? {});
            const absent =
              taskKind(contains ?? {}) === 'ByIsContainModifier' &&
              !contains.Inverse &&
              success === not &&
              checkedAlias &&
              checkedName &&
              (contains.CasterFilter === undefined ||
                targetAlias(contains.CasterFilter) === 'Caster')
                ? { name: checkedName, alias: checkedAlias }
                : undefined;
            descend(success ? 'SuccessTaskList' : 'FailedTaskList', {
              ...frame,
              condition,
              absent
            });
          }
          break;
        }
        case 'Retarget': {
          const alias = targetAlias(row.TargetType);
          const limit = int(values.resolve(row.MaxNumber, row));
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
          const next = {
            ...frame,
            absent: undefined,
            retargeted: true as const,
            selected,
            selectionLimit: selected === 'selected-players' ? limit : undefined
          };
          descend('TaskList', next);
          descend('SuccessTaskList', { ...next, condition: next.condition ?? 'conditional' });
          descend('FailedTaskList', { ...frame, condition: frame.condition ?? 'conditional' });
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
            walk({ ...node, children: [child] }, ability, { ...frame, alternative }, depth + 1);
          break;
        }
        case 'TriggerAbility': {
          const name = row.AbilityName?.Value ?? row.AbilityName;
          const called = typeof name === 'string' ? mounted?.get(name) : undefined;
          if (
            called &&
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
              { condition: frame.condition, alternative: frame.alternative },
              depth + 1
            );
            onStack.delete(called);
          }
          break;
        }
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
  return result;
}
