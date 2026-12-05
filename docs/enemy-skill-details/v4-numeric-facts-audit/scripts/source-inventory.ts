import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseRawJson } from '../../../../scripts/data/raw.js';
import {
  alias,
  bump,
  counts,
  modeOf,
  nodes,
  object,
  references,
  sourceGroup,
  type,
  type Inventory,
  type Raw
} from '../../hit-energy-investigation/source.js';

export const tableNames = [
  'MonsterConfig',
  'MonsterTemplateConfig',
  'MonsterSkillConfig',
  'MonsterSkillUniqueConfig',
  'MonsterStatusConfig',
  'StageConfig',
  'BattleEventConfig',
  'BattleEventSkillConfig',
  'BattleEventData',
  'StageBattleEventConfig',
  'SummonUnitData',
  'MonsterSkillTestConfig'
];
const configDirectories = [
  'ConfigAbility',
  'ConfigCharacter',
  'ConfigGlobalModifier',
  'ConfigGlobalTaskListTemplate',
  'ConfigSummonUnit',
  'ConfigEntity',
  'ConfigCommonSkillPool'
];

export function classification(file: string) {
  const mode = modeOf(file);
  if (/Test(?:_|\.|\d|Config)|\/Test\//i.test(file)) return 'test-named';
  if (/Config\/ConfigGlobal|Common_Additional_Ability/.test(file)) return 'public-definition';
  if (mode !== 'other') return mode;
  if (/\/Avatar\/|\/Servant\/|\/Equip\/|\/RelicAbility|EquipmemtAbility/.test(file))
    return 'comparison';
  return mode;
}

function filesUnder(root: string, directory: string): string[] {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const file = directory + '/' + entry.name;
    if (entry.isDirectory()) return filesUnder(root, file);
    return /(?<!\.layout)\.json$/.test(file) ? [file] : [];
  });
}

export function expressionShape(row: Raw) {
  const expr = row.PostfixExpr ?? (typeof row.OpCodes === 'string' ? row : undefined);
  if (!expr) return String(row.IsDynamic) + ':no-expression';
  const code = typeof expr.OpCodes === 'string' ? expr.OpCodes : '';
  const bytes = Buffer.from(code, 'base64');
  const hex = code && bytes.toString('base64') === code ? [...bytes].join(',') : 'invalid-base64';
  return `${code}|${hex}|${Array.isArray(expr.DynamicHashes) ? expr.DynamicHashes.length : '-'}|${Array.isArray(expr.FixedValues) ? expr.FixedValues.length : '-'}`;
}

export function categories(kind: string, row: Raw): string[] {
  const labels: string[] = [];
  if (kind === 'DamageByAttackProperty') {
    const attack = row.AttackProperty ?? {};
    labels.push(attack.AttackType === 'DOT' ? 'periodic-damage' : 'direct-damage');
    if (Object.hasOwn(attack, 'HitSplitRatio')) labels.push('hit-split');
    if (Object.hasOwn(attack, 'StanceValue')) labels.push('toughness-field');
  } else if (
    /^(?:DamageBy|ApplyDamage|DealDamage|AddDamage|ModifyDamageData|TriggerDot|ExecuteDot|HitDamageSplit)/i.test(
      kind
    )
  )
    labels.push('special-damage');
  if (/^(?:AddModifier|AddGlobalModifier)/.test(kind)) labels.push('modifier-application');
  if (
    /^(?:SetModifier|ModifyModifier|ExtendModifier|ReduceModifier|RemoveModifier|InfectModifier|TriggerModifierCustomEvent)/.test(
      kind
    )
  )
    labels.push('modifier-operation');
  if (kind === 'AddModifier' && row.Chance !== undefined) labels.push('base-chance');
  if (kind === '@modifier') {
    if (row.Properties || row.PropertyList || row.AttributeModifiers || row.DynamicProperties)
      labels.push('modifier-property');
    if (row.LifeTime !== undefined) labels.push('modifier-lifetime');
    if (Object.keys(row).some((key) => /Stack|Layer/.test(key))) labels.push('counter');
  }
  if (
    /^(?:Stack(?:Property|WeakResistance|StatusResistance)|SetAbilityProperty|SetDynamicProperty|ModifyProperty)/.test(
      kind
    )
  )
    labels.push('modifier-property');
  if (
    /^(?:Modify|Set|Change|Add|Remove|Lock|Lose|Recover|Transfer|Share|Cost|Consume).*HP|HealHP/i.test(
      kind
    )
  )
    labels.push(/Heal|Recover/i.test(kind) ? 'healing' : 'hp-operation');
  if (/Shield|Barrier/i.test(kind)) labels.push('shield-or-barrier');
  if (/^ModifySP(?:New)?$/.test(kind)) labels.push('independent-energy');
  if (
    /^(?:Modify|Transfer|Clear|Consume|Restore|Add|Reduce|Set).*(?:SpecialSP|Energy|BoostPoint)|StackAdditionalTeamBoostPoint/i.test(
      kind
    )
  )
    labels.push('special-resource');
  if (/^(?:Damage|Modify|Recover|Restore|Set|Lock|Reset|Add|Enable|Disable).*Stance/i.test(kind))
    labels.push('toughness-operation');
  if (kind === 'ModifyActionDelay') labels.push('action-shift');
  if (
    /^(?:TurnInsert|AddExtraTurn|Insert|ResetAction|ModifyActionValue|SetAction|ForceAction)/i.test(
      kind
    )
  )
    labels.push('other-action');
  if (/LoopExecute|Bounce/i.test(kind)) labels.push('loop');
  if (/^(?:Summon|CreateBattleEvent|SpawnMonster|TriggerBattleEvent)/i.test(kind))
    labels.push('summon-event');
  if (
    /ModifierLayer|ModifierCount|Counter|Limitation|LimitDamage|Cooldown|CompareDynamic|GetEntityCount/i.test(
      kind
    ) &&
    !labels.includes('counter')
  )
    labels.push('counter');
  if (kind === 'SetDynamicValue') labels.push('dynamic-write');
  if (/Retarget|TargetLimit|SetDynamicValueByCharacterCount/i.test(kind))
    labels.push('target-selection');
  if (/StackBoostPointDirty/.test(kind)) labels.push('special-resource');
  return labels;
}

export function loadSource(root: string) {
  const index: Inventory['index'] = {
    ability: new Map(),
    modifier: new Map(),
    template: new Map(),
    projectile: new Map(),
    byFile: new Map(),
    modifiersByFile: new Map()
  };
  const taskTypes = counts(),
    fieldSets = counts(),
    aliases = counts(),
    filesByGroup = counts();
  const categoriesBySource = counts(),
    values = counts(),
    reads = counts(),
    fields = counts();
  const modifierFields = counts(),
    modifierCallbacks = counts(),
    modifierAttributes = counts();
  const definitionScopes = counts(),
    errors: Record<string, string> = {};
  const tables: Record<string, Raw[]> = {};
  const characters = new Map<string, Raw>();
  const files = [
    ...configDirectories.flatMap((name) => filesUnder(root, 'Config/' + name)),
    ...tableNames.map((name) => `ExcelOutput/${name}.json`)
  ].sort();
  for (const file of files) {
    const group = sourceGroup(file);
    const mode = classification(file);
    bump(filesByGroup, group + '|' + mode);
    let data: unknown;
    try {
      data = parseRawJson(readFileSync(join(root, file), 'utf8'));
    } catch (error) {
      errors[file] = (error as Error).message.split('\n')[0];
      continue;
    }
    if (file.startsWith('ExcelOutput/')) {
      if (!Array.isArray(data)) throw Error('Expected array: ' + file);
      tables[file.slice(12, -5)] = data;
    }
    function add(
      kind: 'ability' | 'modifier' | 'template' | 'projectile',
      key: string,
      value: unknown
    ) {
      const refs = references(file, '/' + key, value);
      for (const ref of refs) {
        const matches = index[kind].get(ref.name) ?? [];
        matches.push(ref);
        index[kind].set(ref.name, matches);
        if (kind === 'modifier') {
          bump(definitionScopes, key + '|' + mode);
          for (const field of Object.keys(ref.row)) bump(modifierFields, field);
          for (const callback of ref.row._CallbackList ?? [])
            bump(modifierCallbacks, String(callback.Event ?? '(absent)'));
          for (const field of [
            'Properties',
            'PropertyList',
            'AttributeModifiers',
            'DynamicProperties'
          ])
            if (object(ref.row[field]))
              for (const name of Object.keys(ref.row[field]))
                bump(modifierAttributes, field + '|' + name);
        }
      }
      if ((kind === 'ability' || kind === 'modifier') && refs.length) {
        const scoped = kind === 'ability' ? index.byFile : index.modifiersByFile;
        scoped.set(file, [...(scoped.get(file) ?? []), ...refs]);
      }
    }
    if (object(data)) {
      if (file.startsWith('Config/ConfigCharacter/')) characters.set(file, data);
      add('ability', 'AbilityList', data.AbilityList);
      for (const field of ['GlobalModifiers', 'ModifierMap']) add('modifier', field, data[field]);
      for (const field of ['GlobalTemplates', 'TaskListTemplate'])
        add('template', field, data[field]);
      for (const field of [
        'ProjectileTemplates',
        'ProjectileTemplateMap',
        'TemplateDict',
        'TemplateDataList'
      ])
        add('projectile', field, data[field]);
    }
    for (const { row, pointer, parent } of nodes(data)) {
      const kind = type(row);
      if (kind) {
        bump(taskTypes, kind + '|' + mode);
        if (row.TargetType || row.SplitTarget || row.Target)
          bump(
            aliases,
            kind + '|' + (alias(row.TargetType ?? row.SplitTarget ?? row.Target) || '(structured)')
          );
        const labels = categories(kind, row);
        for (const label of labels) bump(categoriesBySource, label + '|' + mode);
        if (labels.length)
          bump(
            fieldSets,
            kind +
              '|' +
              Object.keys(row)
                .filter((key) => key !== '$type')
                .sort()
                .join(',')
          );
        if (labels.includes('modifier-property')) {
          bump(
            modifierAttributes,
            kind +
              '|' +
              String(row.Property ?? row.PropertyType ?? row.BehaviorFlag ?? '(structured)')
          );
          for (const resistance of Array.isArray(row.StackResistanceList)
            ? row.StackResistanceList
            : [])
            bump(modifierAttributes, kind + '|' + String(resistance.DamageType ?? '(absent)'));
        }
      }
      if (
        Object.hasOwn(row, 'IsDynamic') ||
        Object.hasOwn(row, 'PostfixExpr') ||
        (Object.hasOwn(row, 'OpCodes') && !parent?.PostfixExpr)
      ) {
        bump(values, expressionShape(row) + '|' + mode);
        bump(fields, pointer.split('/').at(-1) + '|' + kind);
      }
      if (object(row.ReadInfo))
        bump(reads, String(row.ReadInfo.Type ?? '(absent)') + '|' + pointer.split('/').at(-3));
      if (/\/Modifiers\/[^/]+$/.test(pointer)) {
        bump(definitionScopes, 'local Modifier|' + mode);
        for (const field of Object.keys(row)) bump(modifierFields, field);
        for (const callback of row._CallbackList ?? [])
          bump(modifierCallbacks, String(callback.Event ?? '(absent)'));
      }
    }
  }
  return {
    index,
    tables,
    characters,
    tasks: {
      files: files.length,
      filesByGroup,
      errors,
      taskTypes,
      fieldSets,
      aliases,
      categoriesBySource
    },
    expressions: { values, fields, reads },
    modifiers: { definitionScopes, modifierFields, modifierCallbacks, modifierAttributes }
  };
}
