import { createReadStream } from 'node:fs';
import { readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import type { DecimalString } from '../../../../src/lib/domain/endgame.js';
import { decimalEquals, isWholeDecimal } from '../../../../scripts/data/decimal.js';
import { effectiveSkillParams, skillDecimal } from '../../../../scripts/data/enemy-skill-params.js';
import { targetAlias } from '../../../../scripts/data/enemy-skill-tasks.js';
import { readRaw, readTable } from '../../../../scripts/data/raw.js';
import { candidateDynamicHash, evaluateStaticExpression } from './expression.js';

type Raw = Record<string, any>;
type Site = { row: Raw; pointer: string; file: string };
type Input = {
  binding: string;
  visibility: string;
  character: string;
  ability: string;
  file: string;
  pointer: string;
  task: string;
  flags: string;
};
type Attr = { callback: string; pointer: string; row: Raw };
type Params = Map<string, readonly (DecimalString | undefined)[]>;

const root = path.resolve(process.env.HSR_DATA_ROOT ?? '../TurnBasedGameData');
const out = process.argv[3] ?? path.resolve(import.meta.dirname, '../statistics');
const tasks = process.argv[2] ?? 'data/audit/enemy-v4/effective-tasks.tsv';
const modifierDir = 'Config/ConfigGlobalModifier';
const files = new Map<string, Promise<Raw>>();
const counts = new Map<string, { sites: number; bindings: Set<string> }>();
const witnesses = new Map<string, object>();
const attributesByDefinition = new WeakMap<Raw, Attr[]>();
const checkedSites = new Set<string>();
const pageBindings = new Set<string>();
const sampleMonsters = new Map([
  ['100204001', '100204001'],
  ['201201001', '201201001'],
  ['200401004', '200401001'],
  ['300305101', '300305101'],
  ['300305105', '300305101'],
  ['300301301', '300301301'],
  ['401401210', '401401201'],
  ['401301004', '401301001'],
  ['406401201', '406401201']
]);

function load(file: string) {
  const loaded = files.get(file) ?? readRaw<Raw>(root, file);
  files.set(file, loaded);
  return loaded;
}

function pointerEscape(s: string) {
  return s.replaceAll('~', '~0').replaceAll('/', '~1');
}

function lookup(row: Raw, pointer: string): Raw | undefined {
  return pointer
    .slice(1)
    .split('/')
    .reduce<Raw | undefined>(
      (node, tag) => node?.[tag.replaceAll('~1', '/').replaceAll('~0', '~')],
      row
    );
}

function count(key: string, binding: string) {
  const bucket = counts.get(key) ?? { sites: 0, bindings: new Set<string>() };
  bucket.sites++;
  bucket.bindings.add(binding);
  counts.set(key, bucket);
}

function taskType(row: Raw): string {
  return String(row.$type ?? '').replace(/^RPG\.GameCore\./, '');
}

function nameOf(value: unknown): string {
  if (typeof value === 'string') return value;
  const wrapped = value as { Value?: unknown } | undefined;
  return typeof wrapped?.Value === 'string' ? wrapped.Value : '';
}

function localMap(file: string, prefix: string, map: Raw, name: string): Site | undefined {
  const row = map && Object.hasOwn(map, name) ? map[name] : undefined;
  return row ? { file, pointer: prefix + '/' + pointerEscape(name), row } : undefined;
}

function resolve(
  input: Input,
  source: Raw,
  name: string,
  globals: Map<string, Site[]>
): { tier: string; site?: Site } {
  if (!name) return { tier: 'unnamed-or-dynamic' };
  // Use the lexical Ability, including for its nested callbacks. Global Modifier
  // callbacks require an explicit parent context to resolve a different Ability's locals.
  const prefix = input.pointer.match(/^\/AbilityList\/\d+/)?.[0];
  if (prefix) {
    const site = localMap(
      input.file,
      prefix + '/Modifiers',
      lookup(source, prefix)?.Modifiers,
      name
    );
    if (site) return { tier: 'ability-local', site };
  }
  const resource = localMap(input.file, '/GlobalModifiers', source.GlobalModifiers, name);
  if (resource) return { tier: 'resource-global', site: resource };
  const mapLocal = localMap(input.file, '/ModifierMap', source.ModifierMap, name);
  if (mapLocal) return { tier: 'resource-modifier-map', site: mapLocal };
  const publicMatches = globals.get(name) ?? [];
  // A public definition is a link candidate. The archive supplies no runtime
  // registry that proves exactly which public maps are mounted in every mode.
  if (publicMatches.length === 1) return { tier: 'public-candidate', site: publicMatches[0] };
  return { tier: publicMatches.length ? 'ambiguous-public' : 'outside-local-and-public' };
}

function findAttributes(definition: Raw): Attr[] {
  const cached = attributesByDefinition.get(definition);
  if (cached) return cached;
  const attrs: Attr[] = [];
  function scan(value: any, pointer: string, callback: string) {
    if (Array.isArray(value)) {
      value.forEach((child, index) => scan(child, pointer + '/' + index, callback));
    } else if (value && typeof value === 'object') {
      if (['StackProperty', 'ModifyProperty', 'RtStackProperty'].includes(taskType(value))) {
        attrs.push({ callback, pointer, row: value });
      }
      for (const [key, child] of Object.entries(value)) {
        if (key === 'Predicate' || key === 'Modifiers') continue;
        scan(
          child,
          pointer + '/' + pointerEscape(key),
          key.startsWith('On') ? key : (value.Event ?? callback)
        );
      }
    }
  }
  scan(definition, '', '');
  attributesByDefinition.set(definition, attrs);
  return attrs;
}

function resolveCallValue(value: unknown, params: Params, ...maps: (Raw | undefined)[]) {
  return evaluateStaticExpression(value, (hash) => {
    const key = String(hash);
    const read = maps.find((map) => map && Object.hasOwn(map, key))?.[key]?.ReadInfo;
    if (!read) return { reason: 'unbound-config-hash' };
    if (read.Type !== 'SkillParam') return { reason: 'non-skill-read:' + read.Type };
    if (!Number.isSafeInteger(read.Index) || read.Index < 0)
      return { reason: 'invalid-skill-index' };
    return params.get(read.TriggerKey)?.[read.Index];
  });
}

function resolveProperty(def: Site, attr: Attr, calls: Map<number, DecimalString | undefined>) {
  const value = attr.row.PropertyValue ?? attr.row.ModifyValue;
  return evaluateStaticExpression(value, (hash) => {
    const slot = def.row.DynamicValues?.Floats?.[String(hash)];
    if (slot?.ReadInfo?.Type !== 'None') return { reason: 'no-matching-local-input-declaration' };
    if (!calls.has(hash)) return { reason: 'no-unique-static-argument' };
    return calls.get(hash);
  });
}

function numericLife(value: unknown): DecimalString | undefined {
  const n = skillDecimal(value);
  return n && isWholeDecimal(n) && !/^[-+]?0+(?:\.0+)?$|^-/.test(n) ? n : undefined;
}

function countsFromRows(rows: Raw[], field: string) {
  return new Map(rows.map((row) => [String(row[field]), row] as const));
}

const [monstersRaw, skillsRaw, uniqueRaw, statuses, globalNames] = await Promise.all([
  readTable<Raw>(root, 'MonsterConfig'),
  readTable<Raw>(root, 'MonsterSkillConfig'),
  readTable<Raw>(root, 'MonsterSkillUniqueConfig'),
  readTable<Raw>(root, 'MonsterStatusConfig'),
  readdir(path.join(root, modifierDir))
]);

const monsters = countsFromRows(monstersRaw, 'MonsterID');
const skills = countsFromRows([...uniqueRaw, ...skillsRaw], 'SkillID');
const paramsByMonster = new WeakMap<Raw, Params>();
function parameters(monster: Raw): Params {
  if (paramsByMonster.has(monster)) return paramsByMonster.get(monster)!;
  const params: Params = new Map();
  for (const id of monster.SkillList ?? []) {
    const skill = skills.get(String(id));
    if (!skill?.SkillTriggerKey) continue;
    const values = effectiveSkillParams(skill, monster);
    const prior = params.get(skill.SkillTriggerKey);
    params.set(
      skill.SkillTriggerKey,
      prior && JSON.stringify(prior) !== JSON.stringify(values) ? [] : (prior ?? values)
    );
  }
  paramsByMonster.set(monster, params);
  return params;
}

const statusByName = new Map<string, string[]>();
for (const status of statuses) {
  if (!status.ModifierName || !['Buff', 'Debuff', 'Other'].includes(status.StatusType)) continue;
  const bucket = statusByName.get(status.ModifierName) ?? [];
  bucket.push(String(status.StatusID));
  statusByName.set(status.ModifierName, bucket);
}

const globals = new Map<string, Site[]>();
for (const filename of globalNames
  .filter((file) => file.endsWith('.json') && !file.endsWith('.layout.json'))
  .sort()) {
  const file = modifierDir + '/' + filename;
  const data = await load(file);
  for (const [name, row] of Object.entries<Raw>(data.ModifierMap ?? {})) {
    const list = globals.get(name) ?? [];
    list.push({ file, pointer: '/ModifierMap/' + pointerEscape(name), row });
    globals.set(name, list);
  }
}

const lines = createInterface({
  input: createReadStream(tasks, { encoding: 'utf8' }),
  crlfDelay: Infinity
});
let header: string[] | undefined;
for await (const line of lines) {
  if (!line) continue;
  if (!header) {
    header = line.replace(/^\uFEFF/, '').split('\t');
    for (const col of [
      'binding',
      'visibility',
      'character',
      'ability',
      'file',
      'pointer',
      'task',
      'flags'
    ]) {
      if (!header.includes(col)) throw Error('missing effective-task column: ' + col);
    }
    continue;
  }
  const values = line.split('\t');
  const input = Object.fromEntries(header.map((key, i) => [key, values[i]])) as Input;
  const type = input.task?.replace(/^RPG\.GameCore\./, '');
  if (
    ![
      'AddModifier',
      'ModifyAddModifierBindValue',
      'SetModifierValue',
      'SetModifierDynamicValue',
      'OverrideModifierName',
      'InfectModifier'
    ].includes(type)
  )
    continue;
  const key = [input.binding, input.file, input.pointer].join('|');
  if (checkedSites.has(key)) continue;
  checkedSites.add(key);
  if (input.visibility === 'page') pageBindings.add(input.binding);
  const source = await load(input.file);
  const task = lookup(source, input.pointer);
  if (!task || taskType(task) !== type) throw Error('Task pointer mismatch: ' + key);
  const [templateId, monsterId, skillId] = input.binding.split(':');
  const monster = monsters.get(monsterId);
  const skill = skills.get(skillId);
  if (!monster || !skill) throw Error('Unknown binding: ' + input.binding);

  count('operation:' + type, input.binding);
  if (type !== 'AddModifier') {
    if (type === 'SetModifierValue')
      count('setter:' + String(task.ValueType ?? 'unspecified'), input.binding);
    continue;
  }
  const name = nameOf(task.ModifierName);
  const statusIds = statusByName.get(name) ?? [];
  const identity = statusIds.length === 1 ? 'unique' : statusIds.length ? 'duplicate' : 'none';
  const flags = input.flags ?? '';
  const uncertainContext =
    /custom-event-candidate|declared-companion|external-ability|other-caster|template-parameters|parallel-template/.test(
      flags
    );
  const context = uncertainContext ? 'candidate-context' : 'binding-context';
  const { tier, site: definition } = resolve(input, source, name, globals);
  const alias = targetAlias(task.TargetType) ?? '(unmapped)';
  count('scope:' + tier, input.binding);
  count('identity:' + identity, input.binding);
  count('target:' + alias, input.binding);
  count('context:' + context, input.binding);
  if (task.LifeTime !== undefined) count('life:apply-field', input.binding);
  if (task.Chance !== undefined) count('chance:apply-field', input.binding);
  if (task.DynamicValues !== undefined) count('arguments:apply-field', input.binding);

  const params = parameters(monster);
  const abilityPointer = input.pointer.match(/^\/AbilityList\/\d+/)?.[0];
  const ability = abilityPointer ? lookup(source, abilityPointer) : undefined;
  const character = await load(input.character);
  const callValue = (value: unknown) =>
    resolveCallValue(
      value,
      params,
      ability?.DynamicValues?.Floats,
      character.DynamicValues?.Floats
    );
  // For dynamic arguments in Modifier callbacks the parent instance is a separate
  // environment. Only fixed argument values are attempted there.
  const externalInput =
    uncertainContext || /modifier-callback|delayed|timeline|inserted-action/.test(flags);
  const scopedValue = (value: unknown) => {
    if (externalInput && (value as Raw | undefined)?.IsDynamic === true)
      return { reason: 'separate-call-environment' };
    return callValue(value);
  };
  const lifeRaw = task.LifeTime;
  const life = lifeRaw === undefined ? undefined : scopedValue(lifeRaw);
  const lifeValue = life && 'value' in life ? numericLife(life.value) : undefined;
  if (lifeValue !== undefined) count('life:apply-positive-integer-static', input.binding);
  const boundDefault = definition?.row.LifeTime;
  const defaultLifeValue = boundDefault === undefined ? undefined : numericLife(boundDefault);
  if (boundDefault !== undefined) count('life:definition-field', input.binding);
  if (defaultLifeValue !== undefined) count('life:definition-positive-integer', input.binding);
  const lifecycle = String(definition?.row.LifeStepMoment ?? '(unspecified)');
  if (definition) count('life-clock:' + lifecycle, input.binding);
  if (definition && (task.LifeTime !== undefined || boundDefault !== undefined))
    count('life:eligible-candidate', input.binding);
  if (
    lifeValue !== undefined &&
    defaultLifeValue !== undefined &&
    !decimalEquals(lifeValue, defaultLifeValue)
  )
    count('life:different-apply-and-definition', input.binding);

  const candidates = new Map<number, DecimalString | undefined>();
  const namedValues: Record<string, unknown> = {};
  for (const [label, value] of Object.entries(task.DynamicValues ?? {})) {
    const hash = candidateDynamicHash(label);
    const evaluated = scopedValue(value);
    const argument = 'value' in evaluated ? evaluated.value : undefined;
    namedValues[label] = { hash, raw: value, ...evaluated };
    candidates.set(hash, candidates.has(hash) ? undefined : argument);
  }

  const fixedPrimaryOnStack = (attr: Attr) =>
    /^\/_CallbackList\/\d+\/CallbackConfig\/\d+$/.test(attr.pointer) &&
    ['OnStack', 'OnCreate'].includes(attr.callback) &&
    taskType(attr.row) === 'StackProperty' &&
    targetAlias(attr.row.TargetType) === 'ModifierOwnerEntity';

  const attrs = definition ? findAttributes(definition.row) : [];
  const effects: object[] = [];
  if (attrs.length) count('property:any', input.binding);
  for (const attr of attrs) {
    const prop = String(attr.row.Property ?? '(unspecified)');
    const receiver = targetAlias(attr.row.TargetType) ?? '(unmapped)';
    const resolved = resolveProperty(definition!, attr, candidates);
    count('property-enum:' + prop, input.binding);
    count('property-target:' + receiver, input.binding);
    if ('value' in resolved) {
      count('property:any-static-node', input.binding);
      count('property-static-enum:' + prop, input.binding);
      if (fixedPrimaryOnStack(attr) && !externalInput) {
        count('property:direct-owner-static-node', input.binding);
        count('property-direct-static-enum:' + prop, input.binding);
        if (identity === 'none')
          count('property:direct-owner-static-without-status', input.binding);
      }
    } else {
      count('property-unresolved:' + resolved.reason, input.binding);
    }
    effects.push({
      callback: attr.callback,
      pointer: definition!.pointer + attr.pointer,
      task: taskType(attr.row),
      property: prop,
      receiver,
      raw: attr.row.PropertyValue ?? attr.row.ModifyValue,
      ...resolved
    });
  }

  const info = {
    binding: input.binding,
    skillNameHash: skill.SkillName?.Hash,
    templateId,
    monsterId,
    skillId,
    trigger: skill.SkillTriggerKey,
    character: input.character,
    ability: input.ability,
    visibility: input.visibility,
    file: input.file,
    pointer: input.pointer,
    flags,
    modifier: name,
    scope: tier,
    statusIds,
    target: alias,
    params: params.get(skill.SkillTriggerKey),
    override: monster.OverrideSkillParams?.filter(
      (row: Raw) => String(row.BOKJJKFCFME) === skillId
    ),
    definition: definition ? { file: definition.file, pointer: definition.pointer } : undefined,
    chance:
      task.Chance === undefined ? undefined : { raw: task.Chance, ...scopedValue(task.Chance) },
    life: {
      raw: lifeRaw,
      resolved: life,
      default: boundDefault,
      clock: lifecycle,
      lifeStepImmediately: task.LifeStepImmediately
    },
    stack: definition?.row.Stacking,
    maxLayer: definition?.row.MaxLayer,
    arguments: namedValues,
    effects
  };
  const sampleKey =
    sampleMonsters.get(skillId) === monsterId ? 'B-skill-' + skillId + '-' + name : undefined;
  if (sampleKey && !witnesses.has(sampleKey)) witnesses.set(sampleKey, info);
  if (sampleMonsters.has(skillId) && info.override?.length) {
    const key = 'B-override-' + skillId + '-' + name;
    if (!witnesses.has(key)) witnesses.set(key, info);
  }
  for (const effect of effects as { property: string; value?: string }[]) {
    const key = 'B-property-' + effect.property;
    if (effect.value !== undefined && !witnesses.has(key)) witnesses.set(key, info);
  }
}

const sortedEntries = <T>(input: Map<string, T>) =>
  [...input].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

if (!counts.get('operation:AddModifier'))
  throw Error('No effective AddModifier sites in the input');
const data = {
  scope:
    'AddModifier task sites in the shared effective task evidence; distinct binding/file/pointer; lexical candidates only',
  warning:
    'Property callback counts are applications times property sites; callback execution and displayed status identity remain separate',
  identityTable: {
    rows: statuses.length,
    namedKeys: statusByName.size,
    uniqueKeys: [...statusByName.values()].filter((ids) => ids.length === 1).length,
    duplicateKeys: [...statusByName.values()].filter((ids) => ids.length > 1).length
  },
  metrics: Object.fromEntries(
    sortedEntries(counts).map(([key, value]) => [
      key,
      {
        sites: value.sites,
        bindings: value.bindings.size,
        pageBindings: [...value.bindings].filter((binding) => pageBindings.has(binding)).length
      }
    ])
  )
};
const witnessData = Object.fromEntries(sortedEntries(witnesses));
await writeFile(path.join(out, 'modifier-effective.json'), JSON.stringify(data, null, 2) + '\n');
await writeFile(
  path.join(out, 'modifier-witnesses.json'),
  JSON.stringify(witnessData, null, 2) + '\n'
);
console.log(
  JSON.stringify({
    applications: data.metrics['operation:AddModifier'],
    property: data.metrics['property:any'],
    witnesses: witnesses.size
  })
);
