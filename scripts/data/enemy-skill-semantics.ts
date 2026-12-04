import type {
  EnemySkillDamageTarget,
  EnemySkillDetailDomain
} from '../../src/lib/domain/neutral.js';
import type { DecimalString } from '../../src/lib/domain/endgame.js';
import { decimalEquals } from './decimal.js';
import { normalizedActionShift, resolveSkillValue } from './enemy-skill-params.js';
import { collectEnemySkillDamage, type EnemySkillDamageDiagnostic } from './enemy-skill-damage.js';
import { resolveEnemySkillEnergy, type EnemySkillEnergyAudit } from './enemy-skill-energy.js';
import {
  abilityTaskTree,
  targetAlias,
  visitTasks,
  type EnemyTaskRaw as Raw
} from './enemy-skill-tasks.js';
export type { EnemySkillDamageDiagnostic } from './enemy-skill-damage.js';

export type EnemySkillChanceDiagnostic =
  'chance-unresolved' | 'chance-unsupported-target' | 'chance-ambiguous-application';

interface Task {
  raw: Raw;
  conditional: boolean;
}

interface SkillSemanticSource {
  skillId: string;
  triggerKey: string;
  params: ReadonlyMap<string, readonly (DecimalString | undefined)[]>;
  character: Raw;
  ability: Raw;
  hitEnergyBase?: unknown;
  executionAbilities?: ReadonlyMap<string, Raw>;
  modifiers?: ReadonlyMap<string, Raw>;
  onEnergyAudit?: (audit: EnemySkillEnergyAudit) => void;
  statusesByModifier: ReadonlyMap<string, string>;
  onDamageDiagnostic?: (reason: EnemySkillDamageDiagnostic) => void;
  onChanceDiagnostic?: (reason: EnemySkillChanceDiagnostic) => void;
}

function target(value: unknown): EnemySkillDamageTarget | 'self' | undefined {
  switch (targetAlias(value)) {
    case 'AbilityTargetEntity':
      return 'primary';
    case 'AbilityTargetAdjoinEntity':
      return 'adjacent';
    case 'AllEnemy':
      return 'all';
    case 'AllTeammate':
      return 'enemy-side';
    case 'Caster':
      return 'self';
    default:
      return undefined;
  }
}

function linkedAbilityNames(character: Raw, triggerKey: string, entry: unknown): Set<string> {
  const names = new Set<string>();
  for (const row of Array.isArray(character.SkillAbilityList) ? character.SkillAbilityList : [])
    if (row.Skill === triggerKey)
      for (const name of Array.isArray(row.AbilityList) ? row.AbilityList : [])
        if (typeof name === 'string') names.add(name);
  if (typeof entry === 'string') names.add(entry);
  return names;
}

export function parseEnemySkillDetail(
  source: SkillSemanticSource
): EnemySkillDetailDomain | undefined {
  const skill = (Array.isArray(source.character.SkillList) ? source.character.SkillList : []).find(
    (row: Raw) => row.Name === source.triggerKey
  );
  const names = linkedAbilityNames(source.character, source.triggerKey, skill?.EntryAbility);
  const abilitiesByName = new Map<string, Raw>(
    (Array.isArray(source.ability.AbilityList) ? source.ability.AbilityList : []).map(
      (row: Raw) => [row.Name, row]
    )
  );
  const abilities = [...abilitiesByName.values()]
    .filter((row) => names.has(row.Name))
    .map(abilityTaskTree);
  const tasks: Task[] = [];
  for (const ability of abilities)
    visitTasks(ability, (raw, conditional) => tasks.push({ raw, conditional }));
  const floats = source.character.DynamicValues?.Floats ?? {};
  const resolve = (value: unknown) => resolveSkillValue(value, source.params, floats);
  const { audit, hitEnergy, energyChanges } = resolveEnemySkillEnergy({
    entry: typeof skill?.EntryAbility === 'string' ? skill.EntryAbility : undefined,
    declared: names,
    target: skill?.TargetInfo?.TargetType,
    base: source.hitEnergyBase,
    abilities: source.executionAbilities ?? abilitiesByName,
    modifiers: source.modifiers,
    resolve
  });
  source.onEnergyAudit?.(audit);
  const damage = collectEnemySkillDamage(
    abilities,
    source.skillId,
    resolve,
    source.onDamageDiagnostic
  );
  const statusCandidates: Array<{
    modifierName: string;
    statusId?: string;
    role: EnemySkillDamageTarget | 'self';
    chance: DecimalString;
  }> = [];
  const invalidApplications = new Set<string>();
  const actionShifts: NonNullable<EnemySkillDetailDomain['actionShifts']> = [];
  for (const { raw, conditional } of tasks) {
    if (raw.$type === 'RPG.GameCore.AddModifier' && raw.Chance !== undefined) {
      const modifierName = String(raw.ModifierName?.Value ?? '');
      const role = target(raw.TargetType);
      if (!modifierName) {
        source.onChanceDiagnostic?.('chance-ambiguous-application');
        continue;
      }
      if (!role) {
        source.onChanceDiagnostic?.('chance-unsupported-target');
        continue;
      }
      const chance = resolve(raw.Chance);
      const key = `${modifierName}:${role}`;
      if (!chance || chance.startsWith('-')) {
        invalidApplications.add(key);
        source.onChanceDiagnostic?.('chance-unresolved');
        continue;
      }
      statusCandidates.push({
        modifierName,
        ...(source.statusesByModifier.has(modifierName)
          ? { statusId: source.statusesByModifier.get(modifierName)! }
          : {}),
        role,
        chance
      });
    }
    if (raw.$type === 'RPG.GameCore.ModifyActionDelay' && !conditional) {
      const value = resolve(raw.AddNormalizedValue);
      const shift = value && normalizedActionShift(value);
      if (shift) actionShifts.push(shift);
    }
  }
  const candidatesByIdentity = new Map<string, typeof statusCandidates>();
  for (const candidate of statusCandidates) {
    const key = `${candidate.modifierName}:${candidate.role}`;
    candidatesByIdentity.set(key, [...(candidatesByIdentity.get(key) ?? []), candidate]);
  }
  const settled: typeof statusCandidates = [];
  for (const [key, candidates] of candidatesByIdentity) {
    if (
      invalidApplications.has(key) ||
      candidates.some((candidate) => !decimalEquals(candidate.chance, candidates[0].chance))
    ) {
      source.onChanceDiagnostic?.('chance-ambiguous-application');
      continue;
    }
    settled.push(candidates[0]);
  }
  const distinct: typeof settled = [];
  for (const candidate of settled) {
    if (
      !distinct.some(
        (existing) =>
          existing.statusId === candidate.statusId &&
          existing.role === candidate.role &&
          decimalEquals(existing.chance, candidate.chance)
      )
    )
      distinct.push(candidate);
  }
  const uniqueApplications: NonNullable<EnemySkillDetailDomain['applications']> = [];
  for (const candidate of distinct) {
    const competitors = distinct.filter(
      (other) => other !== candidate && other.role === candidate.role
    );
    if (
      !candidate.statusId &&
      competitors.some((other) => !decimalEquals(other.chance, candidate.chance))
    ) {
      source.onChanceDiagnostic?.('chance-ambiguous-application');
      continue;
    }
    uniqueApplications.push({
      baseChance: candidate.chance,
      ...(candidate.statusId ? { statusId: candidate.statusId } : {}),
      ...(candidate.role === 'self' ? {} : { target: candidate.role })
    });
  }
  const uniqueShifts = [
    ...new Map(actionShifts.map((shift) => [`${shift.kind}:${shift.ratio}`, shift])).values()
  ];
  if (
    !hitEnergy &&
    !energyChanges &&
    !damage.length &&
    !uniqueApplications.length &&
    uniqueShifts.length !== 1
  )
    return undefined;
  return {
    ...(hitEnergy ? { hitEnergy } : {}),
    ...(energyChanges ? { energyChanges } : {}),
    ...(damage.length ? { damage } : {}),
    ...(uniqueApplications.length ? { applications: uniqueApplications } : {}),
    ...(uniqueShifts.length === 1 ? { actionShifts: uniqueShifts } : {})
  };
}
