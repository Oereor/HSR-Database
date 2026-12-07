import type { DecimalString } from '../../src/lib/domain/endgame.js';
import { canonicalDecimal, decimalEquals, parseDecimal } from './decimal.js';
import {
  abilityTaskTree,
  asTaskRecord,
  childTask,
  targetAlias,
  type EnemyTaskNode,
  type EnemyTaskRaw
} from './enemy-skill-tasks.js';
import {
  dynamicKeyHash,
  decodePostfix,
  evaluateStaticExpression,
  type StaticValueFailure,
  type StaticValueReader
} from './static-postfix.js';

import {
  readResourceExpression,
  resourceScaling,
  type ReadResourceExpression,
  type ResourceExpression
} from './enemy-skill-resource-expression.js';

import { lookupEnemyModifier, modifierName, type ModifierLookup } from './enemy-skill-modifiers.js';

type Raw = EnemyTaskRaw;
type Branches = ReadonlyMap<Raw, boolean>;
type Slot = {
  key: string;
  owner: 'ability' | 'caster';
  value?: DecimalString;
  expression?: ResourceExpression;
};
export interface EnemyStaticState {
  readonly slots: ReadonlyMap<number, Slot>;
  readonly branches: Branches;
}

const EMPTY: EnemyStaticState = { slots: new Map(), branches: new Map() };
const MAX_STATES = 8;
const ZERO = parseDecimal('0');
const ONE = parseDecimal('1');
const MAX_DEPTH = 32;
const MAX_VISITS = 4096;
const WRITE = /^(?:Set|Modify|Reset|Clear|Add|Remove|Define)DynamicValue/;
const CALL =
  /^(?:TriggerAbility|TurnInsertAbility|Include.*TaskListTemplate|Trigger.*TaskListTemplate|Fire.*Projectile)$/;

function kind(raw: Raw): string {
  return typeof raw.$type === 'string' ? raw.$type.replace(/^RPG\.GameCore\./, '') : '';
}

function keyOf(raw: Raw): string | undefined {
  const key = asTaskRecord(raw.DynamicKey)?.Value ?? raw.DynamicKey;
  return typeof key === 'string' && /^[\x20-\x7e]+$/.test(key) ? key : undefined;
}

function slotKey(state: EnemyStaticState): string {
  return JSON.stringify([...state.slots].sort(([a], [b]) => a - b));
}

function join(states: readonly EnemyStaticState[]): readonly EnemyStaticState[] {
  const byValues = new Map<string, EnemyStaticState>();
  for (const state of states) {
    const key = slotKey(state);
    const prior = byValues.get(key);
    byValues.set(
      key,
      prior
        ? {
            slots: state.slots,
            branches: new Map(
              [...prior.branches].filter(([row, choice]) => state.branches.get(row) === choice)
            )
          }
        : state
    );
  }
  if (byValues.size <= MAX_STATES) return [...byValues.values()];
  // Shadow every tracked name at a truncated join, including names present on only one path.
  return [
    {
      branches: EMPTY.branches,
      slots: new Map(
        states.flatMap(({ slots }) =>
          [...slots].map(
            ([hash, slot]) => [hash, { ...slot, value: undefined, expression: undefined }] as const
          )
        )
      )
    }
  ];
}

export function compatibleEnemyBranches(left: Branches, right: Branches): boolean {
  return [...left].every(
    ([predicate, chosen]) => !right.has(predicate) || right.get(predicate) === chosen
  );
}

export function analyzeEnemyStaticValues(
  abilities: Iterable<Raw>,
  base: StaticValueReader,
  options: {
    monsterId?: string;
    modifierLookup?: ModifierLookup;
    resourceBase?: ReadResourceExpression;
    diagnostic?: (reason: StaticValueFailure['reason']) => void;
  } = {}
) {
  const sites = new WeakMap<Raw, readonly EnemyStaticState[]>();
  let visits = 0;
  const reader =
    (state: EnemyStaticState, symbol?: number): StaticValueReader =>
    (hash) => {
      if (hash === symbol) return parseDecimal('1');
      if (state.slots.has(hash)) {
        if (base(hash) !== undefined) return { reason: 'ambiguous-local-read' };
        return state.slots.get(hash)!.value ?? { reason: 'unknown-local-value' };
      }
      return base(hash);
    };
  const inState = (state: EnemyStaticState, value: unknown, symbol?: number) => {
    if (value === undefined) return undefined;
    const result = evaluateStaticExpression(value, reader(state, symbol), 'multi-hash', false);
    if ('value' in result) return result.value;
    options.diagnostic?.(result.reason);
    return undefined;
  };
  const resourceInState = (
    state: EnemyStaticState,
    value: unknown
  ): ResourceExpression | undefined => {
    const read = reader(state);
    const numeric = evaluateStaticExpression(value, read);
    if ('value' in numeric) return { fixed: numeric.value };
    return readResourceExpression(value, (hash) => {
      const local = state.slots.get(hash);
      const numeric = read(hash);
      if (typeof numeric === 'string') return { fixed: numeric };
      if (local)
        return base(hash) === undefined && options.resourceBase?.(hash) === undefined
          ? local.expression
          : undefined;
      return options.resourceBase?.(hash);
    });
  };
  const statesAt = (raw?: Raw) => (raw && sites.get(raw)) ?? [EMPTY];
  const hashAt = (hash: number, raw: Raw): DecimalString | undefined => {
    const states = statesAt(raw);
    const first = states.length ? reader(states[0])(hash) : undefined;
    if (typeof first !== 'string') return;
    if (
      states.slice(1).every((state) => {
        const value = reader(state)(hash);
        return typeof value === 'string' && decimalEquals(value, first);
      })
    )
      return first;
  };
  const resolve = (value: unknown, raw?: Raw, symbol?: number) => {
    const states = statesAt(raw);
    if (!states.length) return undefined;
    const first = inState(states[0], value, symbol);
    if (first === undefined) return undefined;
    return states.slice(1).every((state) => {
      const candidate = inState(state, value, symbol);
      return candidate !== undefined && decimalEquals(first, candidate);
    })
      ? first
      : undefined;
  };

  type Writes = Set<number> | 'unknown';
  const cache = new WeakMap<EnemyTaskNode, Writes>();
  function writes(node: EnemyTaskNode, ability: Raw, depth = 0): Writes {
    if (depth >= MAX_DEPTH) return 'unknown';
    const cached = cache.get(node);
    if (cached) return cached;
    const keys = new Set<number>();
    const raw = node.row;
    const operation = raw && kind(raw);
    if (raw && operation && CALL.test(operation)) return 'unknown';
    if (raw && operation && WRITE.test(operation)) {
      const key = keyOf(raw);
      if (!key) return 'unknown';
      keys.add(dynamicKeyHash(key));
    }

    const children = node.children.map(([, child]) => child);
    if (
      raw &&
      operation &&
      /^(?:AddModifier|RemoveModifier|TriggerModifierCustomEvent)$/.test(operation)
    ) {
      const name = modifierName(raw);
      const binding = name && lookupEnemyModifier(options.modifierLookup, ability, name);
      if (binding && 'definition' in binding)
        children.push(abilityTaskTree(binding.definition.raw));
      else if (
        raw.TargetType === undefined ||
        ['Caster', 'AllDarkTeam', 'AllTeamMember'].includes(targetAlias(raw.TargetType) ?? '')
      )
        return 'unknown';
    }
    for (const child of children) {
      const affected = writes(child, ability, depth + 1);
      if (affected === 'unknown') return affected;
      for (const hash of affected) keys.add(hash);
    }
    cache.set(node, keys);
    return keys;
  }

  function invalidate(state: EnemyStaticState, affected: Writes): EnemyStaticState {
    if (!state.slots.size || (affected !== 'unknown' && !affected.size)) return state;
    return {
      ...state,
      slots: new Map(
        [...state.slots].map(([hash, slot]) => [
          hash,
          affected === 'unknown' || affected.has(hash)
            ? { ...slot, value: undefined, expression: undefined }
            : slot
        ])
      )
    };
  }

  function update(state: EnemyStaticState, raw: Raw, retargeted: boolean): EnemyStaticState {
    const key = keyOf(raw);
    if (!key) return invalidate(state, 'unknown');
    const hash = dynamicKeyHash(key);
    const prior = state.slots.get(hash);
    const target = targetAlias(raw.TargetType);
    const scope = raw.ContextScope;
    const operation = kind(raw);
    if (prior && prior.key !== key) {
      const slots = new Map(state.slots).set(hash, { key: '', owner: 'ability' });
      return { ...state, slots };
    }
    const casterDeclaration =
      operation === 'DefineDynamicValue' && scope === 'TargetEntity' && target === 'Caster';
    const abilityWrite =
      scope === 'ContextAbility' && (raw.TargetType === undefined || target === 'Caster');
    const casterWrite =
      prior?.owner === 'caster' && scope === 'TargetEntity' && target === 'Caster';
    const implicitWrite = scope === undefined && raw.TargetType === undefined && !retargeted;
    const owner =
      casterDeclaration || casterWrite || (implicitWrite && prior?.owner === 'caster')
        ? 'caster'
        : 'ability';
    const assignable =
      (abilityWrite || casterWrite || implicitWrite) && (!prior || prior.owner === owner);
    const value =
      operation === 'SetDynamicValue' && assignable ? inState(state, raw.Value) : undefined;
    const propertyRead =
      operation === 'SetDynamicValueByProperty' &&
      assignable &&
      scope !== 'TargetEntity' &&
      targetAlias(raw.ReadTargetType) === 'Caster';
    const expression =
      value !== undefined
        ? undefined
        : propertyRead && raw.Value === 'MaxHP'
          ? resourceScaling('caster-max-hp')
          : propertyRead && raw.Value === 'Defence'
            ? resourceScaling('caster-defence')
            : operation === 'SetDynamicValue' && assignable
              ? resourceInState(state, raw.Value)
              : undefined;
    return {
      ...state,
      slots: new Map(state.slots).set(hash, {
        key,
        owner,
        ...(value !== undefined ? { value: canonicalDecimal(value) } : {}),
        ...(expression === undefined ? {} : { expression })
      })
    };
  }

  function countPlayers(
    node: EnemyTaskNode,
    row: Raw,
    state: EnemyStaticState,
    retargeted: boolean
  ) {
    if (
      retargeted ||
      targetAlias(row.TargetType) !== 'AllLightTeam' ||
      Object.keys(row).some((key) => !['$type', 'TargetType', 'TaskList'].includes(key))
    )
      return state;
    const body = childTask(node, 'TaskList')?.children;
    const increment = body?.length === 1 ? body[0][1].row : undefined;
    const key = increment && keyOf(increment);
    if (
      !increment ||
      kind(increment) !== 'SetDynamicValue' ||
      !key ||
      increment.TargetType !== undefined ||
      increment.ContextScope !== undefined
    )
      return state;
    const hash = dynamicKeyHash(key);
    const slot = state.slots.get(hash);
    const zero =
      slot?.key === key &&
      slot.owner === 'ability' &&
      slot.value !== undefined &&
      decimalEquals(slot.value, ZERO);
    const decoded = decodePostfix(increment.Value?.PostfixExpr);
    if (!zero || 'reason' in decoded || increment.Value?.IsDynamic !== true) return state;
    const [read, one, add] = decoded.instructions;
    if (
      decoded.instructions.length !== 3 ||
      read.kind !== 'read' ||
      read.hash !== hash ||
      one.kind !== 'fixed' ||
      !decimalEquals(one.value, ONE) ||
      add.kind !== 'add'
    )
      return state;
    return {
      ...state,
      slots: new Map(state.slots).set(hash, {
        key,
        owner: 'ability',
        expression: { players: true }
      })
    };
  }

  function decision(raw: Raw, state: EnemyStaticState): boolean | undefined {
    const predicate = raw.Predicate;
    if (targetAlias(predicate?.TargetType) !== 'Caster') return undefined;
    let equal: boolean | undefined;
    if (predicate.$type === 'RPG.GameCore.ByCompareMonsterID' && options.monsterId) {
      const id = inState(state, predicate.TargetMonsterID);
      if (id !== undefined) equal = decimalEquals(id, parseDecimal(options.monsterId));
    }
    if (
      predicate.$type === 'RPG.GameCore.ByCompareDynamicValue' &&
      predicate.CompareType === 'Equal'
    ) {
      const key = keyOf(predicate);
      const slot = key && state.slots.get(dynamicKeyHash(key));
      const sameScope =
        slot &&
        (slot.owner === 'ability'
          ? predicate.ContextScope === 'ContextAbility'
          : predicate.ContextScope === 'TargetEntity');
      const right = inState(state, predicate.CompareValue);
      if (sameScope && slot.value !== undefined && right !== undefined)
        equal = decimalEquals(slot.value, right);
    }
    return equal === undefined ? undefined : equal !== (predicate.Inverse === true);
  }

  function choose(raw: Raw): boolean | undefined {
    const states = statesAt(raw);
    if (!states.length) return undefined;
    const first = decision(raw, states[0]);
    return first !== undefined && states.every((state) => decision(raw, state) === first)
      ? first
      : undefined;
  }

  function scan(
    list: EnemyTaskNode | undefined,
    input: readonly EnemyStaticState[],
    retargeted: boolean,
    ability: Raw,
    depth: number
  ): readonly EnemyStaticState[] {
    let states = input;
    if (depth >= MAX_DEPTH || visits >= MAX_VISITS) {
      options.diagnostic?.('task-traversal-limit');
      return states.map((state) => invalidate(state, 'unknown'));
    }
    for (const [, node] of list?.children ?? []) {
      if (++visits > MAX_VISITS) return states.map((state) => invalidate(state, 'unknown'));
      const raw = node.row;
      if (!raw) continue;
      sites.set(raw, states);
      const operation = kind(raw);
      if (operation === 'PredicateTaskList') {
        const arms = [true, false].flatMap((choice) =>
          scan(
            childTask(node, choice ? 'SuccessTaskList' : 'FailedTaskList'),
            states.flatMap((state) => {
              const chosen = decision(raw, state);
              if (chosen !== undefined) return chosen === choice ? [state] : [];
              return [{ ...state, branches: new Map(state.branches).set(raw, choice) }];
            }),
            retargeted,
            ability,
            depth + 1
          )
        );
        states = join(arms);
      } else if (operation === 'RandomConfig') {
        const alternatives = childTask(node, 'TaskList')?.children ?? [];
        const outputs = alternatives.flatMap((child) =>
          scan(
            { children: [child], hasRetarget: false, hasDamageBoundary: false },
            states,
            retargeted,
            ability,
            depth + 1
          )
        );
        states = outputs.length ? join(outputs) : states;
      } else if (WRITE.test(operation)) {
        states = states.map((state) => update(state, raw, retargeted));
      } else if (operation === 'Retarget' || /Loop/.test(operation)) {
        const affected = writes(node, ability);
        const safe = states.map((state) => invalidate(state, affected));
        for (const key of ['TaskList', 'SuccessTaskList', 'FailedTaskList'])
          scan(
            childTask(node, key),
            safe,
            retargeted || operation === 'Retarget',
            ability,
            depth + 1
          );
        states =
          operation === 'Retarget'
            ? states.map((state, index) => {
                const counted = countPlayers(node, raw, state, retargeted);
                if (counted === state) return safe[index];
                const slots = new Map(safe[index].slots);
                for (const [hash, slot] of counted.slots)
                  if (
                    slot.expression &&
                    'players' in slot.expression &&
                    state.slots.get(hash) !== slot
                  )
                    slots.set(hash, slot);
                return { ...safe[index], slots };
              })
            : safe;
      } else {
        const affected = writes(node, ability);
        states = states.map((state) => invalidate(state, affected));
      }
    }
    return states;
  }

  const seen = new WeakSet<Raw>();
  function includeAbility(ability: Raw) {
    if (seen.has(ability)) return;
    seen.add(ability);
    const root = abilityTaskTree(ability);
    for (const callback of ['OnStart', 'OnHit', 'OnProjectileHit'])
      scan(childTask(root, callback), [EMPTY], false, ability, 0);
  }
  for (const ability of abilities) includeAbility(ability);
  function includeCallback(list: EnemyTaskNode, ability: Raw) {
    scan(list, [EMPTY], false, ability, 0);
  }
  const reachableStatesAt = (raw: Raw) => sites.get(raw) ?? [];
  return {
    resolve,
    hashAt,
    statesAt,
    reachableStatesAt,
    inState,
    resourceInState,
    includeAbility,
    includeCallback,
    choose
  };
}

export type EnemyStaticValues = ReturnType<typeof analyzeEnemyStaticValues>;
