import { dotDispatchFilters } from './enemy-skill-dot-trigger.js';
import type { ResourceAudit } from './enemy-skill-resources.js';
import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { EnemySkillDetailDomain } from '../../src/lib/domain/neutral.js';
import type { DecimalString } from '../../src/lib/domain/endgame.js';
import type { EnemySkillEnergyAudit } from './enemy-skill-energy.js';
import { readRaw } from './raw.js';
import {
  ENEMY_COMMON_MODIFIER_PATHS,
  scopedEnemyModifiers,
  type ModifierResource
} from './enemy-skill-modifiers.js';
import { decimalEquals } from './decimal.js';
import { effectiveSkillParams, skillDecimal } from './enemy-skill-params.js';
import {
  parseEnemySkillDetail,
  type EnemySkillDamageDiagnostic,
  type EnemySkillChanceDiagnostic
} from './enemy-skill-semantics.js';

type Raw = Record<string, any>;

function abilityPaths(configPath: string): string[] {
  const matchingSuffix = configPath
    .replace('Config/ConfigCharacter/Monster/', 'Config/ConfigAbility/Monster/')
    .replace('_Config', '_Ability');
  const shared = configPath
    .replace('Config/ConfigCharacter/Monster/', 'Config/ConfigAbility/Monster/')
    .replace(/_Config(?:_[^/]*)?\.json$/, '_Ability.json');
  return [...new Set([matchingSuffix, shared])];
}

async function exists(root: string, relative: string): Promise<boolean> {
  return access(path.join(root, relative)).then(
    () => true,
    () => false
  );
}

const MONSTER_ABILITIES = 'Config/ConfigAbility/Monster';

async function indexAbilityFiles(root: string): Promise<Map<string, string[]>> {
  const index = new Map<string, string[]>();
  const files = await readdir(path.join(root, MONSTER_ABILITIES)).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  );
  // The index only shortlists files. Exact names and their owners are checked on the
  // top-level AbilityList after lossless parsing, before any resource is mounted.
  for (const file of files.filter((file) => /_Ability(?:_[^.]*)?\.json$/.test(file)).sort()) {
    const relative = MONSTER_ABILITIES + '/' + file;
    const source = await readFile(path.join(root, relative), 'utf8');
    for (const name of new Set(
      [...source.matchAll(/"Name"\s*:\s*"([^"\\]+)"/g)].map((m) => m[1])
    )) {
      const matches = index.get(name) ?? [];
      matches.push(relative);
      index.set(name, matches);
    }
  }
  return index;
}

/** Build-only facts, keyed first by concrete Monster ID and then by skill ID. */
export async function buildEnemySkillDetails(
  root: string,
  tables: Record<string, Raw[]>,
  onDamageDiagnostic?: (
    monsterId: string,
    skillId: string,
    reason: EnemySkillDamageDiagnostic
  ) => void,
  onChanceDiagnostic?: (
    monsterId: string,
    skillId: string,
    reason: EnemySkillChanceDiagnostic
  ) => void,
  onEnergyAudit?: (monsterId: string, skillId: string, audit: EnemySkillEnergyAudit) => void,
  onStaticDiagnostic?: (monsterId: string, skillId: string, reason: string) => void,
  onResourceAudit?: (monsterId: string, skillId: string, ...args: Parameters<ResourceAudit>) => void
): Promise<Map<string, Map<string, EnemySkillDetailDomain>>> {
  const templates = tables.MonsterTemplateConfig ?? [];
  const monsters = tables.MonsterConfig ?? [];
  const skills = new Map(
    (tables.MonsterSkillConfig ?? []).map((row) => [String(row.SkillID), row])
  );
  const statusesByModifier = new Map<string, string>();
  const duplicateModifiers = new Set<string>();
  for (const row of tables.MonsterStatusConfig ?? []) {
    const name = String(row.ModifierName ?? '');
    const kind = row.StatusType;
    if (!name || !['Buff', 'Debuff', 'Other'].includes(kind)) continue;
    if (statusesByModifier.has(name)) duplicateModifiers.add(name);
    else statusesByModifier.set(name, String(row.StatusID));
  }
  for (const name of duplicateModifiers) statusesByModifier.delete(name);
  const monstersByTemplate = new Map<string, Raw[]>();
  for (const monster of monsters) {
    const key = String(monster.MonsterTemplateID);
    monstersByTemplate.set(key, [...(monstersByTemplate.get(key) ?? []), monster]);
  }
  const configCache = new Map<string, Promise<Raw>>();
  const load = (relative: string) => {
    if (!configCache.has(relative)) configCache.set(relative, readRaw<Raw>(root, relative));
    return configCache.get(relative)!;
  };
  const common: ModifierResource[] = [];
  for (const file of ENEMY_COMMON_MODIFIER_PATHS)
    if (await exists(root, file)) common.push({ file, config: await load(file) });
  const abilityFilesByName = await indexAbilityFiles(root);
  const result = new Map<string, Map<string, EnemySkillDetailDomain>>();
  for (const template of templates) {
    const configPath = template.JsonConfig;
    if (typeof configPath !== 'string' || !configPath.startsWith('Config/ConfigCharacter/Monster/'))
      continue;
    if (!(await exists(root, configPath))) continue;
    const character = await load(configPath);
    const referenced = new Set([
      ...(Array.isArray(character.SkillAbilityList) ? character.SkillAbilityList : []).flatMap(
        (row: Raw) => (Array.isArray(row.AbilityList) ? row.AbilityList : [])
      ),
      ...(Array.isArray(character.SkillList) ? character.SkillList : [])
        .map((row: Raw) => row.EntryAbility)
        .filter((name: unknown): name is string => typeof name === 'string')
    ]);
    const abilityFiles: ModifierResource[] = [];
    for (const candidate of abilityPaths(configPath)) {
      if (!(await exists(root, candidate))) continue;
      const file = await load(candidate);
      if ((file.AbilityList ?? []).some((row: Raw) => referenced.has(row.Name)))
        abilityFiles.push({ file: candidate, config: file });
    }
    const abilitiesByName = new Map<string, Raw>();
    const targetAliasesByAbility = new Map<string, Raw>();
    for (const { config: file } of abilityFiles) {
      for (const row of Array.isArray(file.AbilityList) ? file.AbilityList : []) {
        if (abilitiesByName.has(row.Name)) continue;
        abilitiesByName.set(row.Name, row);
        targetAliasesByAbility.set(row.Name, file.GlobalTargetAlias ?? {});
      }
    }
    const ability: Raw = {
      AbilityList: [...abilitiesByName.values()]
    };
    const executionAbilities = new Map(abilitiesByName);
    const mounted = new Map(abilityFiles.map((resource) => [resource.file, resource]));
    const imported = new Map<string, Raw>();
    const ambientNames: unknown[] = Array.isArray(character.AbilityList)
      ? character.AbilityList
      : [];
    for (const name of new Set<unknown>([...referenced, ...ambientNames])) {
      if (typeof name !== 'string') continue;
      const candidates: Array<{ file: string; config: Raw; row: Raw }> = [];
      for (const file of abilityFilesByName.get(name) ?? []) {
        const config = await load(file);
        for (const row of config.AbilityList ?? [])
          if (row.Name === name) candidates.push({ file, config, row });
      }
      if (candidates.length !== 1) continue;
      const { file, config, row } = candidates[0];
      if (!mounted.has(file)) mounted.set(file, { file, config });
      imported.set(name, row);
    }
    if (!mounted.size) continue;
    const resources = [...mounted.values()];
    // Camera definitions are in the same sparse source directory. Their actual
    // task bodies let the execution reader distinguish them from missing calls.
    for (const candidate of abilityPaths(configPath)) {
      const camera = candidate
        .replace('Config/ConfigAbility/Monster/', 'Config/ConfigAbility/Monster/Camera/')
        .replace('_Ability', '_Camera');
      if (!(await exists(root, camera))) continue;
      const file = await load(camera);
      resources.push({ file: camera, config: file });
      for (const row of Array.isArray(file.AbilityList) ? file.AbilityList : [])
        if (!executionAbilities.has(row.Name)) executionAbilities.set(row.Name, row);
    }
    const modifierLookup = scopedEnemyModifiers(resources, [...mounted.values()], common);
    const dotFilters = dotDispatchFilters([
      ...common.flatMap(({ config }) => Object.values<Raw>(config.ModifierMap ?? {})),
      ...[...mounted.values()].flatMap(({ config }) =>
        Object.values<Raw>(config.GlobalModifiers ?? {})
      )
    ]);
    for (const monster of monstersByTemplate.get(String(template.MonsterTemplateID)) ?? []) {
      const monsterId = String(monster.MonsterID);
      const skillRows = (Array.isArray(monster.SkillList) ? monster.SkillList : [])
        .map((id: unknown) => skills.get(String(id)))
        .filter((row: Raw | undefined): row is Raw => !!row);
      const params = new Map<string, readonly (DecimalString | undefined)[]>();
      for (const row of skillRows) {
        const trigger = String(row.SkillTriggerKey ?? '');
        if (!trigger) continue;
        const values = effectiveSkillParams(row, monster);
        const previous = params.get(trigger);
        const sameValues =
          previous &&
          previous.length === values.length &&
          previous.every(
            (value, index) =>
              value === values[index] ||
              (value !== undefined &&
                values[index] !== undefined &&
                decimalEquals(value, values[index]!))
          );
        params.set(trigger, previous && !sameValues ? [] : (previous ?? values));
      }
      const details = new Map<string, EnemySkillDetailDomain>();
      for (const row of skillRows) {
        const skillId = String(row.SkillID);
        const triggerKey = String(row.SkillTriggerKey ?? '');
        if (!triggerKey) continue;
        const detail = parseEnemySkillDetail({
          monsterId,
          stanceBase: skillDecimal(template.StanceBase),
          onResourceAudit: onResourceAudit
            ? (op, outcome) => onResourceAudit(monsterId, skillId, op, outcome)
            : undefined,
          skillId,
          triggerKey,
          params,
          character,
          ability,
          targetAliasesByAbility,
          executionAbilities,
          modifierLookup,
          dotFilters,
          mountedAbilities: imported,
          hitEnergyBase: row.SPHitBase,
          onEnergyAudit: onEnergyAudit
            ? (audit) => onEnergyAudit(monsterId, skillId, audit)
            : undefined,
          statusesByModifier,
          onStaticDiagnostic: onStaticDiagnostic
            ? (reason) => onStaticDiagnostic(monsterId, skillId, reason)
            : undefined,
          ...(onDamageDiagnostic
            ? {
                onDamageDiagnostic: (reason: EnemySkillDamageDiagnostic) =>
                  onDamageDiagnostic(monsterId, skillId, reason)
              }
            : {}),
          ...(onChanceDiagnostic
            ? {
                onChanceDiagnostic: (reason: EnemySkillChanceDiagnostic) =>
                  onChanceDiagnostic(monsterId, skillId, reason)
              }
            : {})
        });
        if (detail) details.set(skillId, detail);
      }
      if (details.size) result.set(monsterId, details);
    }
  }
  return result;
}
