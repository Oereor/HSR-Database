import type {
  EnemySkillDamageTarget,
  EnemySkillDetailDomain
} from '../../src/lib/domain/neutral.js';
import type { DecimalString } from '../../src/lib/domain/endgame.js';
import { canonicalDecimal, decimalEquals } from './decimal.js';
import type {
  EnemySkillActionShift,
  EnemySkillEffectTarget,
  EnemySkillHealing
} from '../../src/lib/domain/types.js';
import { normalizedActionShift, skillParamReader } from './enemy-skill-params.js';
import { analyzeEnemyStaticValues, type EnemyStaticValues } from './enemy-skill-static.js';
import { collectEnemySkillBounce } from './enemy-skill-bounce.js';
import { collectEnemySkillDamage, type EnemySkillDamageDiagnostic } from './enemy-skill-damage.js';
import { resolveEnemySkillEnergy, type EnemySkillEnergyAudit } from './enemy-skill-energy.js';
import {
  abilityTaskTree,
  childTask,
  targetAlias,
  visitTasks,
  type EnemyTaskNode,
  type EnemyTaskRaw as Raw
} from './enemy-skill-tasks.js';
import {
  readEnemyHealing,
  resourceAuditOperation,
  type ResourceAudit
} from './enemy-skill-resources.js';
import { collectEnemyStatusEffects } from './enemy-skill-status.js';
import type { ModifierLookup } from './enemy-skill-modifiers.js';
export type { EnemySkillDamageDiagnostic } from './enemy-skill-damage.js';

export type EnemySkillChanceDiagnostic =
  'chance-unresolved' | 'chance-unsupported-target' | 'chance-ambiguous-application';

interface Task {
  raw: Raw;
  conditional: boolean;
}

interface SkillSemanticSource {
  monsterId?: string;
  stanceBase?: DecimalString;
  onResourceAudit?: ResourceAudit;
  skillId: string;
  triggerKey: string;
  params: ReadonlyMap<string, readonly (DecimalString | undefined)[]>;
  character: Raw;
  ability: Raw;
  targetAliasesByAbility?: ReadonlyMap<string, Raw>;
  hitEnergyBase?: unknown;
  executionAbilities?: ReadonlyMap<string, Raw>;
  modifierLookup?: ModifierLookup;
  dotFilters?: ReadonlySet<string>;
  mountedAbilities?: ReadonlyMap<string, Raw>;
  onEnergyAudit?: (audit: EnemySkillEnergyAudit) => void;
  statusesByModifier: ReadonlyMap<string, string>;
  onStaticDiagnostic?: (reason: string) => void;
  onDamageDiagnostic?: (reason: EnemySkillDamageDiagnostic) => void;
  onChanceDiagnostic?: (reason: EnemySkillChanceDiagnostic) => void;
}

const DIRECT_CALLBACKS = ['OnStart', 'OnHit', 'OnProjectileHit'];

function actionShift(raw: Raw, resolve: (value: unknown) => DecimalString | undefined) {
  if (
    raw.$type !== 'RPG.GameCore.ModifyActionDelay' ||
    raw.AddValue !== undefined ||
    raw.InitModify ||
    raw.ChangeDelayVersion !== undefined
  )
    return undefined;
  const value = resolve(raw.AddNormalizedValue);
  const shift = value && normalizedActionShift(value);
  return shift ? { ...shift, ratio: canonicalDecimal(shift.ratio) } : undefined;
}

function effectTarget(alias: string | undefined): EnemySkillEffectTarget | undefined {
  switch (alias) {
    case 'Caster':
      return 'self';
    case 'AbilityTargetEntity':
      return 'primary';
    case 'AbilityTargetAdjoinEntity':
      return 'adjacent';
    case 'AbilityTargetAndAdjoinEntity':
      return 'primary-and-adjacent';
    case 'AllEnemy':
      return 'all';
    case 'AllLightTeam':
      return 'player-team';
    case 'AllTeamMember':
    case 'AllDarkTeam':
      return 'enemy-team';
    case 'AllTeammate':
      return 'other-enemies';
    case 'CasterSummonedMinions':
      return 'summons';
    default:
      return undefined;
  }
}

function staticSelectedEnemies(alias: string, aliases: Raw): boolean {
  // Composite aliases select the union of their component selectors.
  return alias.split(' + ').every((name) => {
    const selector = aliases[name];
    const sequence = selector?.Sequence;
    if (selector?.$type !== 'RPG.GameCore.TargetSequence' || sequence?.length !== 2) return false;
    const [team, filter] = sequence;
    const predicate = filter?.Predicate;
    const id = predicate?.TargetMonsterUniqueID;
    return (
      targetAlias(team) === 'AllDarkTeam' &&
      filter?.$type === 'RPG.GameCore.TargetFilter' &&
      predicate?.$type === 'RPG.GameCore.ByCompareMonsterUniqueID' &&
      targetAlias(predicate.TargetType) === 'ParamEntity' &&
      !predicate.Inverse &&
      id?.IsDynamic === false &&
      /^[1-9]\d*$/.test(String(id.FixedValue?.Value))
    );
  });
}

function collectDirectEffects(
  abilities: readonly EnemyTaskNode[],
  source: SkillSemanticSource,
  values: EnemyStaticValues
) {
  const { resolve } = values;
  const actions = new Map<string, EnemySkillActionShift>();
  const healing: EnemySkillHealing[] = [];
  let alternativeGroup = 0;
  const targetIsLocal = (target: EnemySkillEffectTarget) =>
    target === 'primary' || target === 'adjacent' || target === 'primary-and-adjacent';
  const record = (raw: Raw, aliases: Raw, conditional: boolean, retargeted: boolean) => {
    const alias = targetAlias(raw.TargetType);
    const mapped = effectTarget(alias);
    const target = mapped && !(retargeted && targetIsLocal(mapped)) ? mapped : undefined;
    const shift = actionShift(raw, (value) => resolve(value, raw));
    if (shift && target)
      actions.set(JSON.stringify([shift.kind, target, shift.ratio]), { ...shift, target });
    if (raw.$type !== 'RPG.GameCore.HealHP') return;
    const recipient =
      target ?? (alias && staticSelectedEnemies(alias, aliases) ? 'selected-enemies' : undefined);
    const amount = readEnemyHealing(raw, (value) => {
      const scalar = resolve(value, raw);
      return scalar === undefined ? undefined : { fixed: canonicalDecimal(scalar) };
    });
    if (!recipient || !amount) return;
    const fact: EnemySkillHealing = {
      target: recipient,
      ...amount,
      ...(conditional ? { conditional: true } : {})
    };
    healing.push(fact);
    source.onResourceAudit?.('HealHP', 'resolved');
    source.onResourceAudit?.('HealHP', 'published');
  };
  const walk = (list: EnemyTaskNode, aliases: Raw, conditional: boolean, degraded: boolean) => {
    let retargeted = degraded;
    for (const [, task] of list.children) {
      const raw = task.row;
      if (!raw) continue;
      record(raw, aliases, conditional, retargeted);
      if (raw.$type === 'RPG.GameCore.PredicateTaskList') {
        const success = values.choose(raw);
        const first = healing.length;
        let boundary = first;
        for (const key of ['SuccessTaskList', 'FailedTaskList']) {
          if (success !== undefined && success !== (key === 'SuccessTaskList')) continue;
          const branch = childTask(task, key);
          if (branch) walk(branch, aliases, true, retargeted);
          if (key === 'SuccessTaskList') boundary = healing.length;
        }
        if (
          success === undefined &&
          boundary === first + 1 &&
          healing.length === boundary + 1 &&
          healing[first].target === healing[boundary].target &&
          healing[first].scaling === healing[boundary].scaling &&
          !healing[first].alternativeGroup &&
          !healing[boundary].alternativeGroup
        ) {
          const group = ++alternativeGroup;
          healing[first].alternativeGroup = healing[boundary].alternativeGroup = group;
        }
      }
      if (task.hasRetarget) retargeted = true;
    }
  };
  for (const ability of abilities) {
    const aliases = source.targetAliasesByAbility?.get(ability.row?.Name) ?? {};
    const onStart = childTask(ability, 'OnStart');
    for (const callback of DIRECT_CALLBACKS) {
      const list = childTask(ability, callback);
      if (list) walk(list, aliases, false, callback !== 'OnStart' && !!onStart?.hasRetarget);
    }
  }
  return { actionShifts: [...actions.values()], healing };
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
    visitTasks(
      ability,
      (raw, conditional) => {
        tasks.push({ raw, conditional });
        if (source.onResourceAudit) {
          const operation = resourceAuditOperation(raw);
          if (operation) source.onResourceAudit(operation, 'raw');
        }
      },
      false,
      true
    );
  const floats = source.character.DynamicValues?.Floats ?? {};
  const skillValues = skillParamReader(source.params, floats);
  const values = analyzeEnemyStaticValues(
    abilities.flatMap(({ row }) => (row ? [row] : [])),
    skillValues,
    {
      monsterId: source.monsterId,
      modifierLookup: source.modifierLookup,
      diagnostic: source.onStaticDiagnostic
    }
  );
  const { resolve } = values;
  const { audit, hitEnergy, energyChanges, selectedLoops } = resolveEnemySkillEnergy({
    entry: typeof skill?.EntryAbility === 'string' ? skill.EntryAbility : undefined,
    declared: names,
    target: skill?.TargetInfo?.TargetType,
    base: source.hitEnergyBase,
    abilities: source.executionAbilities ?? abilitiesByName,
    modifierLookup: source.modifierLookup,
    prepareAbility: values.includeAbility,
    choose: values.choose,
    resolve
  });
  source.onEnergyAudit?.(audit);
  if (source.onResourceAudit && energyChanges?.some(({ kind }) => kind === 'set')) {
    source.onResourceAudit('SetEnergy', 'resolved');
    source.onResourceAudit('SetEnergy', 'published');
  }
  const { bounce, matched } = collectEnemySkillBounce(selectedLoops, values);
  const damage = collectEnemySkillDamage(
    abilities,
    source.modifierLookup,
    resolve,
    source.onDamageDiagnostic,
    matched
  );
  const statusCandidates: Array<{
    task: Raw;
    modifierName: string;
    statusId?: string;
    role: EnemySkillDamageTarget | 'self';
    chance: DecimalString;
  }> = [];
  const invalidApplications = new Set<string>();
  const { actionShifts, healing } = collectDirectEffects(abilities, source, values);
  const unqualified = new Map<string, EnemySkillActionShift>();
  for (const { raw, conditional } of tasks) {
    if (!values.statesAt(raw).length) continue;
    // Keep the established single-value candidate where callback target scope is unproven.
    if (!actionShifts.length && !conditional) {
      const shift = actionShift(raw, (value) => resolve(value, raw));
      if (shift) unqualified.set(JSON.stringify([shift.kind, shift.ratio]), shift);
    }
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
      const chance = resolve(raw.Chance, raw);
      const key = `${modifierName}:${role}`;
      if (!chance || chance.startsWith('-')) {
        invalidApplications.add(key);
        source.onChanceDiagnostic?.('chance-unresolved');
        continue;
      }
      statusCandidates.push({
        task: raw,
        modifierName,
        ...(source.statusesByModifier.has(modifierName)
          ? { statusId: source.statusesByModifier.get(modifierName)! }
          : {}),
        role,
        chance
      });
    }
  }
  if (!actionShifts.length && unqualified.size === 1) actionShifts.push(...unqualified.values());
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
  const ambient = new Set<Raw>();
  if (skill?.UseType === 'Passive' && skill.SkillType === 'Passive') {
    const registered = new Set<unknown>(source.character.AbilityList ?? []);
    for (const candidate of source.character.SkillList ?? []) {
      if (
        candidate.Name === source.triggerKey ||
        candidate.UseType !== 'Passive' ||
        candidate.SkillType !== 'Passive' ||
        !registered.has(candidate.EntryAbility)
      )
        continue;
      const entry =
        abilitiesByName.get(candidate.EntryAbility) ??
        source.mountedAbilities?.get(candidate.EntryAbility);
      if (entry) ambient.add(entry);
    }
  }
  const resourceRoots = [...names]
    .filter((name) => !abilitiesByName.has(name))
    .flatMap((name) => {
      const row = source.mountedAbilities?.get(name);
      return row ? [row] : [];
    });
  const { statuses: collected, resources } = collectEnemyStatusEffects(
    abilities,
    values,
    source.modifierLookup,
    source.statusesByModifier,
    source.mountedAbilities,
    source.onStaticDiagnostic,
    {
      skillValues: (hash) =>
        floats[String(hash)]?.ReadInfo?.TriggerKey === source.triggerKey
          ? skillValues(hash)
          : undefined,
      primary: targetAlias(skill?.TargetInfo?.TargetType),
      dotFilters: source.dotFilters,
      stanceBase: source.stanceBase,
      audit: source.onResourceAudit,
      ambient,
      extraRoots: resourceRoots
    }
  );
  const statusEffects: NonNullable<EnemySkillDetailDomain['statusEffects']> = [];
  const seen = new Map<Raw, Set<string>>();
  for (const { effect, definition, guard } of collected) {
    const identity = JSON.stringify([effect, guard]);
    const equivalents = seen.get(definition) ?? new Set<string>();
    if (equivalents.has(identity)) continue;
    equivalents.add(identity);
    seen.set(definition, equivalents);
    statusEffects.push({ key: 's' + (statusEffects.length + 1), ...effect });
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
    const peers = statusCandidates.filter(
      ({ modifierName, role, chance }) =>
        modifierName === candidate.modifierName &&
        role === candidate.role &&
        decimalEquals(chance, candidate.chance)
    );
    if (
      peers.every(({ task }) =>
        collected.some(
          ({ task: source, effect }) =>
            source === task &&
            effect.baseChance !== undefined &&
            decimalEquals(effect.baseChance, candidate.chance)
        )
      ) &&
      peers.length
    )
      continue;
    uniqueApplications.push({
      baseChance: candidate.chance,
      ...(candidate.statusId ? { statusId: candidate.statusId } : {}),
      ...(candidate.role === 'self' ? {} : { target: candidate.role })
    });
  }
  if (
    !hitEnergy &&
    !energyChanges &&
    !damage.length &&
    !uniqueApplications.length &&
    !actionShifts.length &&
    !healing.length &&
    !bounce.length &&
    !statusEffects.length &&
    !resources.length
  )
    return undefined;
  return {
    ...(hitEnergy ? { hitEnergy } : {}),
    ...(energyChanges ? { energyChanges } : {}),
    ...(damage.length ? { damage } : {}),
    ...(uniqueApplications.length ? { applications: uniqueApplications } : {}),
    ...(actionShifts.length ? { actionShifts } : {}),
    ...(healing.length ? { healing } : {}),
    ...(bounce.length ? { bounce } : {}),
    ...(statusEffects.length ? { statusEffects } : {}),
    ...(resources.length ? { resources } : {})
  };
}
