import { isDeepStrictEqual } from 'node:util';

import {
  effectiveSkillParams,
  resolveSkillValue
} from '../../../scripts/data/enemy-skill-params.js';
import { canonicalDecimal, multiplyDecimals, parseDecimal } from '../../../scripts/data/decimal.js';
import type { DecimalString } from '../../../src/lib/domain/endgame.js';
import {
  alias,
  damage,
  decimal,
  dynamicSource,
  location,
  object,
  ptr,
  ratioKind,
  references,
  resourceProperty,
  resourceTask,
  rows,
  specialDamage,
  str,
  type
} from './source.js';
import type { Inventory, Raw, Ref } from './source.js';

type Params = ReadonlyMap<string, readonly (DecimalString | undefined)[]>;
export type Task = {
  file: string;
  pointer: string;
  ability: string;
  kind: string;
  context: string;
  flags: string[];
  chain: string[];
  target: string;
  role: string;
  effectiveTarget: string;
  ratioKind: string;
  ratio?: DecimalString;
  ratioRaw?: unknown;
  dynamic: string;
  split?: DecimalString;
  splitKind: string;
  splitDynamic: string;
  multiplicity?: DecimalString;
  splitRaw?: unknown;
  details: Record<string, unknown>;
};
type Scope = {
  ref: Ref;
  ability: Ref;
  chain: string[];
  flags: string[];
  target: string;
  callbackEvent: string;
  loopCount: string;
  multiplicity?: DecimalString;
  environment: Raw[];
};
type Index = Inventory['index'];

const retarget = /^(?:Retarget|Set.*Target)/;
const repeat = /Loop|Repeat|Bounce/;
const summon = /^(?:Summon|CreateBattleEvent|SpawnMonster|TriggerBattleEvent)/;
const delayed = /Wait|Delay|PauseTo|TurnInsert/;
const branch = /Success|Failed|^On(?:Change|Then|Else)|Case|Branch/i;
const withheld = new Set([
  'Predicate',
  'Condition',
  'Conditions',
  'DynamicValues',
  'Modifiers',
  'GlobalModifiers',
  'TaskListTemplate',
  'GlobalTemplates',
  'TargetInfo'
]);
const addFlag = (flags: string[], flag: string) =>
  flags.includes(flag) ? flags : [...flags, flag];

const roles: Record<string, string> = {
  AbilityTargetEntity: 'primary',
  AbilityTargetAdjoinEntity: 'adjacent',
  AllEnemy: 'all',
  AllTeammate: 'enemy-side',
  Caster: 'self',
  ModifierOwnerEntity: 'modifier-owner',
  ParamEntity: 'callback-target',
  HitTarget: 'callback-target'
};
export function abilityFiles(file: string) {
  const candidate = file.replace('Config/ConfigCharacter/', 'Config/ConfigAbility/');
  return [
    ...new Set([
      candidate.replace('_Config', '_Ability'),
      candidate.replace(/_Config(?:_[^/]*)?\.json$/, '_Ability.json')
    ])
  ];
}

function linked(character: Raw, trigger: string) {
  const entries = rows(character.SkillList).filter((row) => row.Name === trigger);
  const entryNames = new Set(entries.map((row) => str(row.EntryAbility)).filter(Boolean));
  const companions = rows(character.SkillAbilityList)
    .filter((row) => row.Skill === trigger)
    .flatMap((row) =>
      Array.isArray(row.AbilityList) ? row.AbilityList.map(str).filter(Boolean) : []
    );
  return { entries, entryNames: [...entryNames], companions: [...new Set(companions)] };
}

export function triggerParams(skillRows: Raw[], monster: Raw): Params {
  const params = new Map<string, readonly (DecimalString | undefined)[]>();
  for (const row of skillRows) {
    const trigger = str(row.SkillTriggerKey);
    if (!trigger) continue;
    const values = effectiveSkillParams(row, monster);
    const previous = params.get(trigger);
    params.set(
      trigger,
      previous && JSON.stringify(previous) !== JSON.stringify(values) ? [] : (previous ?? values)
    );
  }
  return params;
}

type Resolution = { ref?: Ref; issue?: string; shared?: boolean };
function resolveRef(preferred: Ref[][], all: Ref[], name: string): Resolution {
  for (const scope of [...preferred, all]) {
    const matches = [
      ...new Map(
        scope.filter((ref) => ref.name === name).map((ref) => [location(ref), ref])
      ).values()
    ];
    if (matches.length > 1) return { issue: 'ambiguous' };
    if (matches.length === 1) return { ref: matches[0], shared: scope === all };
  }
  return { issue: 'missing' };
}

function chosenDynamicEnvironment(scope: Scope, character: Raw) {
  return [
    ...scope.environment,
    scope.ability.row.DynamicValues?.Floats,
    character.DynamicValues?.Floats
  ].filter(object);
}

export function trace(
  characterFile: string,
  character: Raw,
  monster: Raw,
  trigger: string,
  params: Params,
  index: Index,
  observe?: (event: {
    file: string;
    pointer: string;
    row: Raw;
    ability: string;
    ref: Ref;
    flags: string[];
    chain: string[];
    target: string;
    effectiveTarget: string;
    callbackEvent: string;
    floats: Raw[];
  }) => void
) {
  const links = linked(character, trigger);
  const concreteFiles = abilityFiles(characterFile);
  const referenced = new Set([
    ...rows(character.SkillList).map((row) => row.EntryAbility),
    ...rows(character.SkillAbilityList).flatMap((row) => row.AbilityList ?? [])
  ]);
  // Same file ordering and qualification as buildEnemySkillDetails.
  const localFiles = concreteFiles
    .map((file) => index.byFile.get(file) ?? [])
    .filter((refs) => refs.some(({ name }) => referenced.has(name)));
  const local = localFiles.flat();
  const mounted = new Set([
    ...links.companions,
    ...links.entryNames,
    ...(Array.isArray(character.AbilityList) ? character.AbilityList.map(str) : []),
    ...(Array.isArray(monster.AbilityNameList) ? monster.AbilityNameList.map(str) : [])
  ]);
  const tasks: Task[] = [];
  const issues = new Set<string>();
  const notes = new Set<string>();
  const abilityEdges = new Set<string>();
  const visitedAbility = new Set<string>();
  const active = new Set<string>();
  let visitedNodes = 0;

  const abilityRef = (name: string, scope?: Scope) =>
    resolveRef(
      [...localFiles, index.byFile.get(scope?.ability.file ?? '') ?? []],
      index.ability.get(name) ?? [],
      name
    );

  for (const name of new Set([...links.entryNames, ...links.companions])) {
    if (localFiles.filter((refs) => refs.some((ref) => ref.name === name)).length > 1)
      notes.add('ability-file-precedence:' + name);
  }

  function visit(ref: Ref, scope: Scope, asAbility = false) {
    if (active.has(location(ref))) {
      (scope.flags.includes('modifier-callback') || scope.flags.includes('declared-companion')
        ? notes
        : issues
      ).add('reference-cycle:' + location(ref));
      return;
    }
    active.add(location(ref));
    if (asAbility) {
      visitedAbility.add(location(ref));
      for (const [key, value] of Object.entries(ref.row)) {
        if (!/^On/.test(key)) continue;
        const flags = key === 'OnStart' ? scope.flags : addFlag(scope.flags, 'ability-lifecycle');
        walk(value, ref.pointer + '/' + ptr(key), { ...scope, flags });
      }
    } else {
      walk(ref.row, ref.pointer, scope);
    }
    active.delete(location(ref));
  }

  function follow(
    kind: keyof Omit<Index, 'byFile' | 'modifiersByFile'>,
    name: string,
    pointer: string,
    scope: Scope,
    flags: string[],
    indirect = false,
    globalOnly = false
  ) {
    const diagnostic =
      indirect ||
      scope.flags.includes('declared-companion') ||
      scope.flags.includes('modifier-callback')
        ? notes
        : issues;
    if (!name) {
      diagnostic.add(kind + '-dynamic-reference:' + scope.ref.file + '#' + pointer);
      return;
    }
    const all = index[kind].get(name) ?? [];
    const fromAbility =
      kind === 'modifier'
        ? references(
            scope.ability.file,
            scope.ability.pointer + '/Modifiers',
            scope.ability.row.Modifiers
          )
        : kind === 'template'
          ? references(
              scope.ability.file,
              scope.ability.pointer + '/TaskListTemplate',
              scope.ability.row.TaskListTemplate
            )
          : [];
    const bySource = [...new Set([scope.ref.file, scope.ability.file])].map((file) =>
      all.filter((ref) => ref.file === file)
    );
    const result =
      kind === 'ability'
        ? abilityRef(name, scope)
        : resolveRef(
            globalOnly
              ? []
              : [
                  fromAbility,
                  ...bySource,
                  all.filter((ref) => local.some((ability) => ability.file === ref.file))
                ],
            globalOnly
              ? all.filter((ref) => ref.file.startsWith('Config/ConfigGlobalTaskListTemplate/'))
              : all,
            name
          );
    if (!result.ref) {
      diagnostic.add(kind + '-' + result.issue + ':' + name + '@' + scope.ref.file + '#' + pointer);
      return;
    }
    const ref = result.ref;
    if (kind === 'ability' && result.shared && !mounted.has(name))
      flags = addFlag(flags, 'external-ability');
    if (kind !== 'ability' && result.shared && !/ConfigGlobal/.test(ref.file))
      flags = addFlag(flags, 'external-definition');
    const edge = location(scope.ref) + '|' + pointer + '|' + location(ref);
    if (kind === 'ability' && !indirect && !scope.flags.includes('declared-companion'))
      abilityEdges.add(edge);
    const ability = kind === 'ability' ? ref : scope.ability;
    visit(
      ref,
      { ...scope, ref, ability, flags, chain: [...scope.chain, edge] },
      kind === 'ability'
    );
  }

  function walk(value: unknown, pointer: string, scope: Scope): boolean {
    if (++visitedNodes > 16000) {
      issues.add('traversal-node-limit');
      return true;
    }
    if (Array.isArray(value)) {
      let current = scope;
      let changed = false;
      for (const [index, child] of value.entries()) {
        if (walk(child, pointer + '/' + index, current)) {
          current = { ...current, flags: addFlag(current.flags, 'retarget-context') };
          changed = true;
        }
      }
      return changed;
    }
    if (!object(value)) return false;
    const kind = type(value);
    const current = value.DynamicValues?.Floats
      ? { ...scope, environment: [value.DynamicValues.Floats, ...scope.environment] }
      : scope;
    const flags = repeat.test(kind) ? addFlag(current.flags, 'repeat') : current.flags;
    const target = alias(value.TargetType) || alias(value.SplitTarget);
    const targetRole = roles[target] ?? (target ? 'unmapped' : '');
    const callbacks = [value.Event, value.CallbackType, value.CallbackEvent, value.EventType]
      .map(str)
      .filter(Boolean);
    const callbackEvent = callbacks.join(',') || current.callbackEvent;
    observe?.({
      file: scope.ref.file,
      pointer,
      row: value,
      ability: current.ability.name,
      ref: scope.ref,
      flags,
      chain: current.chain,
      target,
      effectiveTarget: current.target,
      callbackEvent,
      floats: chosenDynamicEnvironment(current, character)
    });
    const dynamic = (input: Raw) =>
      dynamicSource(input, chosenDynamicEnvironment(current, character));
    const production = (input: unknown) => {
      const characterFloats = character.DynamicValues?.Floats ?? {};
      const hashes = object(input) ? input.PostfixExpr?.DynamicHashes : undefined;
      if (Array.isArray(hashes)) {
        const floats = chosenDynamicEnvironment(current, character);
        for (const hash of hashes) {
          const key = String(hash);
          const local = floats.find((map) => Object.hasOwn(map, key));
          if (local && !isDeepStrictEqual(local[key]?.ReadInfo, characterFloats[key]?.ReadInfo))
            return undefined;
        }
      }
      return resolveSkillValue(input, params, characterFloats);
    };
    const loopCount = repeat.test(kind)
      ? (production(value.MaxLoopCount) ?? decimal(value.MaxLoopCount) ?? 'unknown')
      : current.loopCount;
    // Establish an execution count only for a flat loop with a fixed bound and no task
    // that can branch, retarget, exit, or schedule another hit.
    const completeLoop =
      kind === 'LoopExecuteTaskList' &&
      !current.flags.includes('repeat') &&
      value.MaxLoopCount?.IsDynamic === false &&
      Object.keys(value).every((key) => ['$type', 'TaskList', 'MaxLoopCount'].includes(key)) &&
      /^[1-9]\d*$/.test(loopCount) &&
      rows(value.TaskList).every((child) =>
        [damage, 'VCameraConfigChange', 'WaitSecond'].includes(type(child))
      );
    const multiplicity = repeat.test(kind)
      ? completeLoop
        ? parseDecimal(loopCount)
        : undefined
      : current.multiplicity;
    const independent = kind === 'ModifySP' || kind === 'ModifySPNew';
    const resource = resourceTask.test(kind) || !!resourceProperty(value);
    if (kind === damage || specialDamage.test(kind) || resource || summon.test(kind)) {
      const attack = object(value.AttackProperty) ? value.AttackProperty : {};
      const form = kind === damage ? ratioKind(attack) : { kind: 'n/a' };
      const ratio =
        form.fixed ?? (form.kind === 'dynamic' ? production(attack.SPHitRatio) : undefined);
      const ratioSource = form.kind === 'dynamic' ? dynamic(attack.SPHitRatio) : '';
      const split = ratioKind(attack, 'HitSplitRatio');
      const details: Record<string, unknown> = {};
      if (resource || specialDamage.test(kind) || summon.test(kind)) {
        for (const [key, entry] of Object.entries(value)) {
          if (
            key === 'TargetType' ||
            key === '$type' ||
            (!independent &&
              !/^(?:Modify|Add|Fixed|Set|Clear|Transfer|Damage|HP|Floor|Stance|SP|Percent|Ratio|SelfSplit|TargetSplit|Tag|Ignore|Summon|BattleEvent|Monster|AttackData_|.*Property)/.test(
                key
              )) ||
            /TaskList|Display|Effect|Animation/.test(key)
          )
            continue;
          if (!object(entry) || entry.IsDynamic !== true) {
            details[key] = entry;
            continue;
          }
          const expression = entry.PostfixExpr;
          const unary =
            independent &&
            expression?.OpCodes === 'AQAOEQ==' &&
            Array.isArray(expression.FixedValues) &&
            expression.FixedValues.length === 0 &&
            Array.isArray(expression.DynamicHashes) &&
            expression.DynamicHashes.length === 1 &&
            Number.isSafeInteger(expression.DynamicHashes[0]) &&
            Object.keys(expression).length === 3;
          const operand = unary
            ? production({ ...entry, PostfixExpr: { ...expression, OpCodes: 'AQAR' } })
            : undefined;
          details[key] = {
            expression,
            reads: dynamic(entry),
            resolved:
              operand !== undefined
                ? canonicalDecimal(multiplyDecimals([operand, parseDecimal('-1')]))
                : production(entry),
            ...(independent ? { raw: entry } : {}),
            ...(operand !== undefined ? { operand, operation: 'negate-skill-param' } : {})
          };
        }
        if (resourceProperty(value)) details.resourceProperty = resourceProperty(value);
      }
      if (callbackEvent) details.event = callbackEvent;
      if (loopCount) details.loopCount = loopCount;
      if (kind === damage && attack.AttackType) details.attackType = attack.AttackType;
      if (kind === damage && (attack.IsNotHit === true || value.IsNotHit === true))
        details.isNotHit = true;
      if (kind === damage && attack.IsIndirectDamage === true) details.isIndirect = true;
      if (kind === damage && attack.DamageValue)
        details.fixedOrIndependentDamage = attack.DamageValue;
      if (kind === damage && attack.DamagePercentage)
        details.damageScale = production(attack.DamagePercentage) ?? attack.DamagePercentage;
      tasks.push({
        file: scope.ref.file,
        pointer,
        ability: current.ability.name,
        kind,
        flags,
        context: flags.includes('declared-companion') ? 'declared-companion' : 'entry-path',
        chain: current.chain,
        target,
        role: targetRole,
        effectiveTarget: current.target,
        ratioKind:
          kind === damage && !object(value.AttackProperty) ? 'invalid-property' : form.kind,
        ratio,
        ratioRaw: attack.SPHitRatio,
        dynamic: ratioSource,
        split:
          split.fixed ?? (split.kind === 'dynamic' ? production(attack.HitSplitRatio) : undefined),
        splitKind: kind === damage ? split.kind : 'n/a',
        splitDynamic: split.kind === 'dynamic' ? dynamic(attack.HitSplitRatio) : '',
        multiplicity,
        splitRaw: attack.HitSplitRatio,
        details
      });
    }

    let propagatedRetarget = false;
    if (kind === 'TriggerAbility' || kind === 'TurnInsertAbility') {
      const inserted = kind === 'TurnInsertAbility';
      const remote = target !== 'Caster' && !!target;
      const abilityFlags = inserted
        ? addFlag(flags, 'inserted-action')
        : remote
          ? addFlag(flags, 'other-caster')
          : flags;
      const start = tasks.length;
      follow('ability', str(value.AbilityName), pointer, current, abilityFlags);
      if (tasks.slice(start).some((task) => task.flags.includes('retarget-context')))
        propagatedRetarget = true;
    }
    if (kind === 'IncludeTaskListTemplate' || kind === 'IncludeGlobalTaskListTemplate') {
      const templateFlags =
        value.DynamicValues || value.ParamTarget ? addFlag(flags, 'template-parameters') : flags;
      follow(
        'template',
        str(value.Name),
        pointer,
        current,
        templateFlags,
        false,
        kind === 'IncludeGlobalTaskListTemplate'
      );
    }
    if (kind === 'TriggerParallelTaskListTemplate') {
      const names = Array.isArray(value.Templates) ? value.Templates : [];
      for (const entry of names)
        follow(
          'template',
          str(entry) || str(entry.Name),
          pointer,
          current,
          addFlag(flags, 'parallel-template')
        );
    }
    if (/^(?:AddModifier|TriggerModifierCustomEvent)$/.test(kind)) {
      const name = str(value.ModifierName) || str(value.ModifierKey);
      if (name)
        follow('modifier', name, pointer, current, addFlag(flags, 'modifier-callback'), true);
    }
    if (
      kind === 'TriggerModifierCustomEvent' &&
      !str(value.ModifierName) &&
      !str(value.ModifierKey)
    ) {
      notes.add('custom-event-runtime-listeners:' + scope.ref.file + '#' + pointer);
      for (const modifier of index.modifiersByFile.get(scope.ref.file) ?? []) {
        for (const [i, callback] of rows(modifier.row._CallbackList).entries()) {
          if (callback.Event !== 'OnCustomEvent') continue;
          const ref = {
            ...modifier,
            pointer: modifier.pointer + '/_CallbackList/' + i,
            row: callback
          };
          visit(ref, {
            ...current,
            ref,
            flags: addFlag(addFlag(flags, 'modifier-callback'), 'custom-event-candidate'),
            chain: [...scope.chain, location(scope.ref) + '|' + pointer + '|' + location(ref)]
          });
        }
      }
    }
    if (/Projectile/.test(kind)) {
      const name =
        str(value.ProjectileTemplateName) ||
        str(value.Projectile?.TemplateName) ||
        str(value.NewProjectile?.TemplateName);
      if (name)
        follow('projectile', name, pointer, current, addFlag(flags, 'projectile-callback'), true);
    }

    let changed = propagatedRetarget || retarget.test(kind);
    for (const [key, child] of Object.entries(value)) {
      if (withheld.has(key) || (!Array.isArray(child) && !object(child))) continue;
      let childFlags = flags;
      let childTarget = current.target;
      if (retarget.test(kind)) {
        childFlags = addFlag(childFlags, 'retarget-context');
        const count = production(value.MaxNumber) ?? decimal(value.MaxNumber);
        childTarget =
          target +
          (value.ByRandom ? ':random' : '') +
          (value.MaxNumber !== undefined ? ':' + (count ?? 'dynamic') : '');
      }
      if (
        branch.test(key) ||
        (key === 'TaskList' && (value.Predicate || /Random|Switch/.test(kind)))
      )
        childFlags = addFlag(childFlags, 'conditional');
      if (key.startsWith('OnProjectile')) childFlags = addFlag(childFlags, 'projectile-callback');
      else if (key.startsWith('On')) childFlags = addFlag(childFlags, 'callback:' + key);
      if (key === '_CallbackList' || key === 'CallbackConfig' || key === 'OnDynamicValueChange')
        childFlags = addFlag(childFlags, 'callback');
      if (delayed.test(kind) || key === 'OnInsertAbort')
        childFlags = addFlag(childFlags, 'delayed');
      if (key === 'EventList' || /Timeline|AnimEvent/.test(kind))
        childFlags = addFlag(childFlags, 'timeline');
      // Flag unknown task-list owners instead of treating their children as a linear sequence.
      if (
        key === 'TaskList' &&
        kind &&
        childFlags === flags &&
        !/^TaskList$|Execute.*TaskList/.test(kind)
      )
        childFlags = addFlag(childFlags, 'task-list-owner:' + kind);
      changed =
        walk(child, pointer + '/' + ptr(key), {
          ...current,
          flags: childFlags,
          target: childTarget,
          callbackEvent,
          loopCount,
          multiplicity
        }) || changed;
    }
    return changed;
  }

  if (links.entryNames.length !== 1)
    issues.add(links.entryNames.length ? 'ambiguous-entry' : 'missing-entry');
  for (const name of links.entryNames) {
    const result = abilityRef(name);
    if (!result.ref) {
      issues.add('entry-' + result.issue + ':' + name);
      continue;
    }
    const ref = result.ref;
    visit(
      ref,
      {
        ref,
        ability: ref,
        chain: [],
        flags: result.shared ? ['shared-entry'] : [],
        target: '',
        callbackEvent: '',
        loopCount: '',
        environment: []
      },
      true
    );
  }
  const entryReached = new Set(visitedAbility);
  for (const name of links.companions) {
    const result = abilityRef(name);
    if (!result.ref) {
      notes.add('companion-' + result.issue + ':' + name);
      continue;
    }
    const ref = result.ref;
    if (entryReached.has(location(ref))) continue;
    visit(
      ref,
      {
        ref,
        ability: ref,
        chain: [],
        flags: ['declared-companion'],
        target: '',
        callbackEvent: '',
        loopCount: '',
        environment: []
      },
      true
    );
  }
  const entryMode = links.entries
    .map((row) => str(row.UseType) + '/' + str(row.TargetInfo?.TargetType))
    .join(',');
  return {
    tasks,
    issues,
    notes,
    entryMode,
    entries: links.entryNames,
    abilityEdges: abilityEdges.size
  };
}
export type Trace = ReturnType<typeof trace>;
