import { targetAlias, asTaskRecord, type EnemyTaskRaw as Raw } from './enemy-skill-tasks.js';
import { dynamicKeyHash, type StaticValueFailure } from './static-postfix.js';

export interface ModifierResource {
  file: string;
  config: Raw;
}

export interface ModifierDefinition {
  raw: Raw;
  file?: string;
  pointer: string;
  scope: 'ability' | 'resource' | 'mounted' | 'common';
}

type ModifierResolution = { definition: ModifierDefinition } | { reason: 'missing' | 'ambiguous' };
export type ModifierLookup = (ability: Raw, name: string) => ModifierResolution;

export const ENEMY_COMMON_MODIFIER_PATHS = [
  'Config/ConfigGlobalModifier/GlobalModifier_Common_Property.json',
  'Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json'
] as const;

function pointerKey(key: string) {
  return key.replaceAll('~', '~0').replaceAll('/', '~1');
}

export function modifierName(raw: Raw): string | undefined {
  const field: unknown = raw.ModifierName ?? raw.ModifierKey;
  const name = typeof field === 'string' ? field : asTaskRecord(field)?.Value;
  return typeof name === 'string' && name.length > 0 ? name : undefined;
}

/** Resolve one presence predicate, retaining the caster scope for internal evaluation only. */
export function modifierPresence(
  predicate: unknown,
  lookup: ModifierLookup | undefined,
  ability: Raw,
  registered?: ReadonlyMap<string, string>
) {
  const outer = asTaskRecord(predicate);
  if (!outer) return undefined;
  const inverted = outer.$type === 'RPG.GameCore.ByNot';
  if (inverted && Object.keys(outer).some((key) => !['$type', 'Predicate'].includes(key)))
    return undefined;
  let row = inverted ? asTaskRecord(outer.Predicate) : outer;
  for (let depth = 0; depth < 8; depth++) {
    if (row?.$type !== 'RPG.GameCore.ByAnd' && row?.$type !== 'RPG.GameCore.ByAny') break;
    if (
      row.PredicateList?.length !== 1 ||
      Object.keys(row).some((key) => !['$type', 'PredicateList'].includes(key))
    )
      return undefined;
    row = asTaskRecord(row.PredicateList[0]);
  }
  if (
    row?.$type !== 'RPG.GameCore.ByIsContainModifier' ||
    Object.keys(row).some(
      (key) => !['$type', 'TargetType', 'ModifierName', 'Inverse', 'CasterFilter'].includes(key)
    ) ||
    (row.Inverse !== undefined && typeof row.Inverse !== 'boolean')
  )
    return undefined;
  const plainAlias = (value: unknown) => {
    const target = asTaskRecord(value);
    if (
      target &&
      ((target.$type !== undefined && target.$type !== 'RPG.GameCore.TargetAlias') ||
        Object.keys(target).some((key) => key !== 'Alias' && key !== '$type'))
    )
      return undefined;
    return targetAlias(value);
  };
  const name = modifierName(row);
  const alias = plainAlias(row.TargetType);
  const casterOnly = row.CasterFilter !== undefined;
  if (!name || !alias || (casterOnly && plainAlias(row.CasterFilter) !== 'Caster'))
    return undefined;
  const binding = lookupEnemyModifier(lookup, ability, name);
  if ('reason' in binding && (binding.reason !== 'missing' || !registered?.has(name)))
    return undefined;
  return {
    name,
    alias,
    casterOnly,
    negated: inverted !== (row.Inverse === true),
    definition: 'definition' in binding ? binding.definition : undefined
  };
}

function definitionIn(
  dictionary: Raw | undefined,
  name: string,
  pointer: string,
  scope: ModifierDefinition['scope'],
  file?: string
): ModifierDefinition | undefined {
  if (!dictionary || !Object.hasOwn(dictionary, name)) return undefined;
  const raw = asTaskRecord(dictionary[name]);
  return raw && { raw, file, pointer: pointer + '/' + pointerKey(name), scope };
}

export function lookupEnemyModifier(
  lookup: ModifierLookup | undefined,
  ability: Raw,
  name: string
): ModifierResolution {
  if (lookup) return lookup(ability, name);
  const definition = definitionIn(ability.Modifiers, name, '/Modifiers', 'ability');
  return definition ? { definition } : { reason: 'missing' };
}

export function scopedEnemyModifiers(
  resources: readonly ModifierResource[],
  mounted: readonly ModifierResource[],
  common: readonly ModifierResource[]
): ModifierLookup {
  const owners = new WeakMap<Raw, { resource: ModifierResource; index: number }>();
  for (const resource of resources)
    for (const [index, ability] of (resource.config.AbilityList ?? []).entries())
      owners.set(ability, { resource, index });
  return (ability, name) => {
    const owner = owners.get(ability);
    const path = owner ? '/AbilityList/' + owner.index : '';
    const local = definitionIn(
      ability.Modifiers,
      name,
      path + '/Modifiers',
      'ability',
      owner?.resource.file
    );
    if (local) return { definition: local };
    const own =
      owner &&
      definitionIn(
        owner.resource.config.GlobalModifiers,
        name,
        '/GlobalModifiers',
        'resource',
        owner.resource.file
      );
    if (own) return { definition: own };
    if (!owner) return { reason: 'missing' };
    const candidates = [
      ...mounted
        .filter((resource) => resource !== owner.resource)
        .map(({ config, file }) =>
          definitionIn(config.GlobalModifiers, name, '/GlobalModifiers', 'mounted', file)
        ),
      ...common.map(({ config, file }) =>
        definitionIn(config.ModifierMap, name, '/ModifierMap', 'common', file)
      )
    ].filter((candidate) => candidate !== undefined);
    return candidates.length === 1
      ? { definition: candidates[0] }
      : { reason: candidates.length ? 'ambiguous' : 'missing' };
  };
}

type ModifierArgumentOrigin = 'explicit' | 'default' | 'omitted' | 'unknown' | 'invalid';

export type ModifierArgumentReader<T> = {
  (hash: number): T | StaticValueFailure | undefined;
  origin(hash: number): ModifierArgumentOrigin | undefined;
};

export function bindModifierArguments<T>(
  definition: ModifierDefinition,
  args: unknown,
  resolve: (value: unknown) => T | undefined,
  diagnostic?: (reason: string) => void
): ModifierArgumentReader<T> {
  const declarations = asTaskRecord(definition.raw.DynamicValues?.Floats) ?? {};
  const explicit = new Map<number, unknown[]>();
  for (const [name, value] of Object.entries(asTaskRecord(args) ?? {})) {
    if (!/^[\x20-\x7e]+$/.test(name)) continue;
    const hash = dynamicKeyHash(name);
    explicit.set(hash, [...(explicit.get(hash) ?? []), value]);
  }
  const slots = new Map<number, T | StaticValueFailure>();
  const origins = new Map<number, ModifierArgumentOrigin>();
  for (const [hash, provided] of explicit) {
    const receiver = declarations[String(hash)];
    if (provided.length !== 1 || receiver?.ReadInfo?.Type !== 'None') {
      origins.set(hash, 'invalid');
      diagnostic?.('modifier-argument-binding');
      slots.set(hash, { reason: 'modifier-argument-binding', hash });
      continue;
    }
    const value = resolve(provided[0]);
    origins.set(hash, value === undefined ? 'unknown' : 'explicit');
    if (value === undefined) diagnostic?.('modifier-argument-unknown');
    else diagnostic?.('modifier-argument-resolved');
    slots.set(hash, value ?? { reason: 'modifier-argument-unknown', hash });
  }
  for (const [key, receiver] of Object.entries(declarations)) {
    const hash = Number(key);
    if (String(hash) !== key || !Number.isInteger(hash) || slots.has(hash)) continue;
    // Explicit, local input defaults can be read in exactly the same way as fixed arguments.
    if (receiver?.ReadInfo?.Type === 'None' && Object.hasOwn(receiver, 'DefaultValue')) {
      const fixed = asTaskRecord(receiver.DefaultValue);
      const value = fixed?.IsDynamic === false ? resolve(fixed) : undefined;
      origins.set(hash, value === undefined ? 'unknown' : 'default');
      diagnostic?.(value === undefined ? 'modifier-default-unknown' : 'modifier-default-resolved');
      slots.set(hash, value ?? { reason: 'modifier-default-unknown', hash });
    } else if (
      receiver?.ReadInfo?.Type === 'None' &&
      Object.keys(receiver).length === 1 &&
      Object.keys(receiver.ReadInfo).every((key) => key === 'Type' || key === 'Index') &&
      (args === undefined || asTaskRecord(args))
    ) {
      origins.set(hash, 'omitted');
    }
  }
  return Object.assign((hash: number) => slots.get(hash), {
    origin: (hash: number) => origins.get(hash)
  });
}
