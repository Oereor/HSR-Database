import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { parseRawJson } from '../../../scripts/data/raw.js';
import { parseDecimal, canonicalDecimal, compareDecimals } from '../../../scripts/data/decimal.js';
import type { DecimalString } from '../../../src/lib/domain/endgame.js';

// The inventory deliberately preserves unknown upstream shapes for review.
export type Raw = Record<string, any>;
export type Counts = Record<string, number>;
export type Ref = { file: string; pointer: string; row: Raw; name: string };
export const rows = (value: unknown): Raw[] => (Array.isArray(value) ? value : []);
export const object = (value: unknown): value is Raw =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
export const type = (row: Raw): string =>
  String(row.$type ?? '')
    .split('.')
    .at(-1)!;
export const str = (value: unknown): string =>
  typeof value === 'string' ? value : object(value) ? str(value.Value) : '';
export const alias = (value: unknown): string => (object(value) ? str(value.Alias) : str(value));
export const ptr = (key: string | number) =>
  String(key).replaceAll('~', '~0').replaceAll('/', '~1');
export const sorted = <T>(items: Iterable<T>) => [...items].sort();
export const counts = (): Counts => Object.create(null);
export function bump(tally: Counts, key: string, amount = 1) {
  tally[key] = (tally[key] ?? 0) + amount;
}
export function decimal(value: unknown): DecimalString | undefined {
  try {
    const raw = object(value) ? value.Value : value;
    return canonicalDecimal(
      parseDecimal(typeof raw === 'number' && Number.isSafeInteger(raw) ? String(raw) : raw)
    );
  } catch {
    return undefined;
  }
}
export function ratioKind(property: Raw, field = 'SPHitRatio') {
  if (!Object.hasOwn(property, field)) return { kind: 'missing' };
  const value = property[field];
  if (!object(value)) return { kind: 'anomaly' };
  if (value.IsDynamic === true) return { kind: 'dynamic' };
  const fixed = value.IsDynamic === false ? decimal(value.FixedValue) : undefined;
  if (fixed === undefined) return { kind: 'anomaly' };
  const relative = compareDecimals(fixed, parseDecimal('1'));
  return {
    kind: fixed.startsWith('-')
      ? 'negative'
      : fixed === '0'
        ? 'zero'
        : relative === 0
          ? 'one'
          : relative < 0
            ? 'fraction'
            : 'above-one',
    fixed
  };
}

export const damage = 'DamageByAttackProperty';
export const specialDamage =
  /^(?:DamageBy(?!AttackProperty)|DamageStance|LoseHP|HitDamageSplit|ModifyDamageData|SetHP|ForceKill|KillEntity|TriggerDot)/i;
export const resourceTask =
  /^(?:(?:Modify|Transfer|Clear|Consume|Restore|Add|Reduce|Set)(?:.*(?:SP|Energy|BoostPoint))(?:$|New)|StackAdditionalTeamBoostPoint)/i;
export const energyField =
  /^(?:SPHitBase|SPHitRatio|SPBase|SPMultipleRatio|HitSplitRatio|SPNeed|BPNeed|StanceValue|StanceDamageType|StanceModifyRatio|SPRecoveryRatio|SPRecoveryEfficiency|CurrentSP|CurrentSpecialSP|MaxSpecialSP|.*(?:SPHit|EnergyRecovery|SPRecovery|SPEfficiency).*)$/i;
const energyValue =
  /^(?:(?:.*_)?(?:SPHitRatio|SPHitBase|SPRatio(?:Base)?|SPRecoveryRatio|SPRecoveryEfficiency|CurrentSP|CurrentSpecialSP|MaxSP|CurrentBP))$/i;
const resourceCallback =
  /^(?:On(?:Listen|Before|After).*(?:SPChange|SPCost|Hit|(?:Pre|Post)Damage)|OnHit|OnProjectileHit)/;
export function resourceProperty(row: Raw): string {
  return [
    row.Property,
    row.PropertyType,
    row.PropertyName,
    row.RuntimePropertyType,
    row.PropertyKey,
    ...(Array.isArray(row.Properties) ? row.Properties : [])
  ]
    .map(str)
    .filter((key) => energyValue.test(key))
    .join(',');
}

export function* nodes(
  value: unknown,
  pointer = '',
  parent?: Raw,
  ancestors: readonly Raw[] = []
): Generator<{ row: Raw; pointer: string; parent?: Raw; ancestors: readonly Raw[] }> {
  if (Array.isArray(value)) {
    for (const [index, child] of value.entries())
      yield* nodes(child, pointer + '/' + index, parent, ancestors);
  } else if (object(value)) {
    yield { row: value, pointer, parent, ancestors };
    const lineage =
      Object.hasOwn(value, '$type') || value.DynamicValues ? [...ancestors, value] : ancestors;
    for (const [key, child] of Object.entries(value)) {
      if (object(child) || Array.isArray(child))
        yield* nodes(child, pointer + '/' + ptr(key), value, lineage);
    }
  }
}

export function configs(root: string, relative: string): string[] {
  return readdirSync(path.join(root, relative), { withFileTypes: true }).flatMap((entry) => {
    const file = relative + '/' + entry.name;
    if (entry.isDirectory()) return configs(root, file);
    return entry.name.endsWith('.json') && !entry.name.endsWith('.layout.json') ? [file] : [];
  });
}

export function modeOf(file: string) {
  if (/AetherDivide/i.test(file)) return 'AetherDivide';
  if (/GridFight|CurrencyWars/i.test(file)) return 'GridFight';
  if (/FinalityBattle/i.test(file)) return 'FinalityBattle';
  if (/ElationBattle/i.test(file)) return 'ElationBattle';
  if (/Boxing|SilverWolfEvent|ChallengePeakBattle|\/Activity\//i.test(file)) return 'activity';
  if (/BattleEvent/i.test(file)) return 'battle-event';
  if (/ConfigAbility\/Monster|ConfigCharacter\/Monster/.test(file)) return 'monster-directory';
  return 'other';
}
export function sourceGroup(file: string) {
  const parts = file.split('/');
  if (parts[0] === 'ExcelOutput') return parts[0];
  return ['ConfigAbility', 'ConfigCharacter'].includes(parts[1]) && parts.length > 3
    ? parts.slice(0, 3).join('/')
    : parts.slice(0, 2).join('/');
}

type Metric = {
  attackData: number;
  damageTasks: number;
  missingAttackProperty: number;
  ratioKind: Counts;
  ratioFixed: Counts;
  ratioDynamic: Counts;
  damageRatioKind: Counts;
  splitKind: Counts;
  splitFixed: Counts;
  ratioAndSplit: Counts;
  fields: Counts;
  resourceTasks: Counts;
  ordinaryEnergyFieldSets: Counts;
  ordinaryEnergyOperands: Counts;
  ordinaryEnergyAliases: Counts;
  splitDynamic: Counts;
  hitTypes: Counts;
  callbackFields: Counts;
  specialDamage: Counts;
  evidence: Record<string, string[]>;
};
function metric(): Metric {
  return {
    attackData: 0,
    damageTasks: 0,
    missingAttackProperty: 0,
    ratioKind: counts(),
    ratioFixed: counts(),
    ratioDynamic: counts(),
    damageRatioKind: counts(),
    splitKind: counts(),
    splitFixed: counts(),
    ratioAndSplit: counts(),
    fields: counts(),
    resourceTasks: counts(),
    ordinaryEnergyFieldSets: counts(),
    ordinaryEnergyOperands: counts(),
    ordinaryEnergyAliases: counts(),
    splitDynamic: counts(),
    hitTypes: counts(),
    callbackFields: counts(),
    specialDamage: counts(),
    evidence: Object.create(null)
  };
}
export type Inventory = ReturnType<typeof inventory>;

function namedEntries(value: unknown) {
  if (Array.isArray(value)) return rows(value).map((row, i) => [String(i), row.Name, row] as const);
  return object(value)
    ? Object.entries(value).map(([key, row]) => [ptr(key), key, row] as const)
    : [];
}
function insert(index: Map<string, Ref[]>, ref: Ref) {
  const matches = index.get(ref.name) ?? [];
  matches.push(ref);
  index.set(ref.name, matches);
}
export function location(ref: Ref) {
  return ref.file + '#' + ref.pointer;
}
export function references(file: string, pointer: string, value: unknown): Ref[] {
  return namedEntries(value)
    .filter(([, name, row]) => typeof name === 'string' && object(row))
    .map(([key, name, row]) => ({ file, pointer: pointer + '/' + key, name, row }));
}

export function inventory(root: string, configFiles: readonly string[]) {
  const index = {
    ability: new Map<string, Ref[]>(),
    modifier: new Map<string, Ref[]>(),
    template: new Map<string, Ref[]>(),
    projectile: new Map<string, Ref[]>(),
    byFile: new Map<string, Ref[]>(),
    modifiersByFile: new Map<string, Ref[]>()
  };
  const groups = new Map<string, Metric>();
  const fileGroups = counts();
  const readErrors: Record<string, string> = {};
  const files = new Set(configFiles);
  const pattern =
    '"(?:[^"]*(?:SPHit|SPRecovery|EnergyRecovery)[^"]*|SPBase|SPMultipleRatio|HitSplitRatio|StanceValue)"\\s*:|RPG\\.GameCore\\.(?:DamageByAttackProperty|AttackData|(?:Modify|Transfer|Clear|Restore|Set)[A-Za-z]*(?:SP|Energy|BoostPoint)|HitDamageSplit)';
  try {
    const hits = execFileSync(
      'rg',
      [
        '-l',
        '--color',
        'never',
        '--glob',
        '*.json',
        '--glob',
        '!*.layout.json',
        '-e',
        pattern,
        '-e',
        '"SPRatio(?:Base)?"',
        'Config',
        'ExcelOutput',
        'Stages',
        'Story'
      ],
      { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 ** 2 }
    );
    for (const file of hits.trim().split('\n').filter(Boolean)) files.add(file);
  } catch (error) {
    if ((error as { status?: number }).status !== 1) throw error;
  }

  for (const file of sorted(files)) {
    const group = sourceGroup(file);
    bump(fileGroups, group);
    let data: unknown;
    try {
      data = parseRawJson(readFileSync(path.join(root, file), 'utf8'));
    } catch (error) {
      readErrors[file] = (error as Error).message.split('\n')[0];
      continue;
    }
    if (
      object(data) &&
      (file.startsWith('Config/ConfigAbility/') ||
        /ConfigGlobalModifier|ConfigGlobalTaskListTemplate|ProjectileTemplate|ConfigSummonUnit|\/Activity\//.test(
          file
        ))
    ) {
      for (const ref of references(file, '/AbilityList', data.AbilityList)) {
        insert(index.ability, ref);
        const local = index.byFile.get(file) ?? [];
        local.push(ref);
        index.byFile.set(file, local);
      }
      const modifiers = ['GlobalModifiers', 'ModifierMap'].flatMap((key) =>
        references(file, '/' + key, data[key])
      );
      for (const ref of modifiers) insert(index.modifier, ref);
      if (modifiers.length) index.modifiersByFile.set(file, modifiers);
      for (const key of ['GlobalTemplates', 'TaskListTemplate'])
        for (const ref of references(file, '/' + key, data[key])) insert(index.template, ref);
      for (const key of [
        'ProjectileTemplates',
        'ProjectileTemplateMap',
        'TemplateDict',
        'TemplateDataList'
      ])
        for (const ref of references(file, '/' + key, data[key])) insert(index.projectile, ref);
    }
    const mode = modeOf(file);
    const keys = ['all', group, 'mode:' + mode, group + ':' + mode];
    const metrics = keys.map((key) => {
      const value = groups.get(key) ?? metric();
      groups.set(key, value);
      return value;
    });
    for (const { row, pointer, parent, ancestors } of nodes(data)) {
      const task = type(row);
      const attackData =
        task === 'AttackData' ||
        (!!parent && parent.AttackProperty === row) ||
        Object.hasOwn(row, 'SPHitRatio');
      const property = resourceProperty(row);
      const resource = resourceTask.test(task) || !!property;
      const matchingFields = Object.keys(row).filter((key) => energyField.test(key));
      const matchingCallbacks = [
        ...Object.keys(row).filter((key) => resourceCallback.test(key)),
        ...Object.values(row).filter(
          (v): v is string => typeof v === 'string' && resourceCallback.test(v)
        )
      ];
      const unusualDamage = specialDamage.test(task);
      if (
        !attackData &&
        task !== damage &&
        !resource &&
        !unusualDamage &&
        !matchingFields.length &&
        !matchingCallbacks.length
      )
        continue;
      const ratio = ratioKind(row);
      const split = ratioKind(row, 'HitSplitRatio');
      const dynamicSplit =
        split.kind === 'dynamic'
          ? dynamicSource(
              row.HitSplitRatio,
              ancestors.map((a) => a.DynamicValues?.Floats).reverse()
            )
          : '';
      const ordinaryEnergy = task === 'ModifySP' || task === 'ModifySPNew';
      const context =
        ratio.kind === 'dynamic'
          ? dynamicSource(row.SPHitRatio, ancestors.map((a) => a.DynamicValues?.Floats).reverse())
          : '';
      for (const metric of metrics) {
        const sample = (key: string) => {
          const list = (metric.evidence[key] ??= []);
          if (list.length < 2) list.push(file + '#' + pointer);
        };
        if (attackData) {
          metric.attackData++;
          if (dynamicSplit) {
            bump(metric.splitDynamic, dynamicSplit);
            sample('split:' + dynamicSplit);
          }
          bump(metric.hitTypes, (row.AttackType ?? 'absent') + (row.IsNotHit ? ':IsNotHit' : ''));
          bump(metric.ratioKind, ratio.kind);
          bump(metric.splitKind, split.kind);
          if (ratio.fixed !== undefined) bump(metric.ratioFixed, ratio.fixed);
          if (split.fixed !== undefined) bump(metric.splitFixed, split.fixed);
          if (context) {
            bump(metric.ratioDynamic, context);
            sample('ratio:' + context);
          }
          if (split.kind !== 'missing')
            bump(
              metric.ratioAndSplit,
              (ratio.fixed ?? ratio.kind) + '/' + (split.fixed ?? split.kind)
            );
          if (
            ratio.kind === 'missing' ||
            ratio.kind === 'zero' ||
            ratio.kind === 'above-one' ||
            ratio.kind === 'anomaly' ||
            ratio.kind === 'negative'
          )
            sample('ratio:' + ratio.kind);
        }
        if (task === damage) {
          metric.damageTasks++;
          if (!object(row.AttackProperty)) metric.missingAttackProperty++;
          bump(
            metric.damageRatioKind,
            object(row.AttackProperty) ? ratioKind(row.AttackProperty).kind : 'invalid-property'
          );
        }
        if (ordinaryEnergy) {
          const fields = Object.keys(row)
            .filter((key) => key !== 'TargetType' && key !== '$type')
            .sort();
          bump(metric.ordinaryEnergyFieldSets, task + ':' + fields.join(','));
          bump(metric.ordinaryEnergyAliases, task + ':' + (alias(row.TargetType) || 'implicit'));
          for (const field of fields) {
            const value = row[field];
            if (!object(value)) continue;
            const fixed = value.IsDynamic === false ? decimal(value.FixedValue) : undefined;
            const operand =
              value.IsDynamic === true
                ? 'dynamic:' + (value.PostfixExpr?.OpCodes ?? 'missing')
                : fixed === undefined
                  ? 'other'
                  : fixed.startsWith('-')
                    ? 'negative'
                    : fixed === '0'
                      ? 'zero'
                      : 'positive';
            const key = task + ':' + field + ':' + operand;
            bump(metric.ordinaryEnergyOperands, key);
            sample('ordinary-energy:' + key);
          }
        }
        if (resource) {
          bump(metric.resourceTasks, task || 'resource-property');
          sample('resource:' + (task || property));
          if (property) sample('resource-property:' + property);
        }
        if (unusualDamage) {
          bump(metric.specialDamage, task);
          sample('damage:' + task);
        }
        for (const key of matchingFields) {
          bump(metric.fields, key);
          if (/SPHit|SPRecovery|EnergyRecovery|SPBase|SPMultipleRatio/.test(key))
            sample('field:' + key);
        }
        for (const key of matchingCallbacks) bump(metric.callbackFields, key);
      }
    }
  }
  return {
    index,
    statistics: { files: files.size, fileGroups, readErrors, groups: Object.fromEntries(groups) }
  };
}

export function dynamicSource(value: Raw, floatMaps: unknown[]): string {
  const expr = value.PostfixExpr;
  const hashes = Array.isArray(expr?.DynamicHashes) ? expr.DynamicHashes : [];
  const reads = hashes.map((hash: unknown) => {
    const entry = floatMaps.find((map) => object(map) && Object.hasOwn(map, String(hash)));
    const read = object(entry) ? entry[String(hash)]?.ReadInfo : undefined;
    return read?.Type === 'SkillParam'
      ? `SkillParam(${read.TriggerKey}:${read.Index})`
      : (read?.Type ?? (entry ? 'no-ReadInfo' : 'no-local-key'));
  });
  return (expr?.OpCodes ?? 'no-opcodes') + ':' + (reads.join(',') || 'no-hashes');
}
