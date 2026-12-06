import type { DecimalString } from '../../src/lib/domain/endgame.js';
import type {
  EnemyHealingScaling,
  EnemyResourceAmount,
  EnemySkillResourceFact,
  EnemyStatusTarget
} from '../../src/lib/domain/types.js';
import {
  addDecimals,
  canonicalDecimal,
  compareDecimals,
  internalStanceToToughness,
  multiplyDecimals,
  parseDecimal
} from './decimal.js';
import { normalizedEnergyChange } from './enemy-skill-energy.js';
import type { ResourceExpression } from './enemy-skill-resource-expression.js';
import { asTaskRecord, targetAlias, type EnemyTaskRaw as Raw } from './enemy-skill-tasks.js';

export type ResourceRead = (raw: unknown) => ResourceExpression | undefined;
export type ResourceAudit = (
  operation: string,
  outcome: 'raw' | 'candidate' | 'qualified' | 'resolved' | 'published' | 'unresolved' | 'technical'
) => void;
type Fact = EnemySkillResourceFact;
type Condition = Fact['condition'];
type ResourceFrame = {
  target: (raw: unknown) => EnemyStatusTarget | undefined;
  condition?: Condition;
  trigger?: Fact['trigger'];
  modifierName?: string;
  enemyPrimary?: boolean;
  playerPrimary?: boolean;
  applierIsCaster?: boolean;
  stanceBase?: DecimalString;
  allocatedShield?: boolean;
  healingPerLayer?: boolean;
  phaseTransition?: boolean;
};

const PREFIX = 'RPG.GameCore.';
const ZERO = parseDecimal('0');
const ONE = parseDecimal('1');
const NEGATIVE = parseDecimal('-1');
const ENEMY_TARGETS = new Set<EnemyStatusTarget>([
  'self',
  'enemy-team',
  'other-enemies',
  'selected-enemies',
  'summons'
]);
const RESOURCE_OPERATIONS = new Set([
  'DamageStance',
  'ReduceStanceRatio',
  'ResetStance',
  'SetStanceCount',
  'LockStance',
  'SetMonsterStanceVulnerable',
  'InitShield',
  'ModifyShield',
  'ModifyShieldMax',
  'HealHP',
  'LoseHP',
  'LoseHPByRatio',
  'SetHP',
  'LockHP',
  'ModifyLoseHPData',
  'ModifyTeamBoostPoint',
  'ModifyTeamBoostPointMax',
  'StackBoostPointDirty',
  'ModifySP',
  'ModifySPNew',
  'ModifySpecialSP',
  'HitDamageSplit'
]);

export function resourceOperation(row: Raw) {
  const op =
    typeof row.$type === 'string' && row.$type.startsWith(PREFIX)
      ? row.$type.slice(PREFIX.length)
      : '';
  return RESOURCE_OPERATIONS.has(op) ? op : undefined;
}

export function resourceAuditOperation(row: Raw) {
  const operation = resourceOperation(row);
  if (
    (operation === 'ModifySP' || operation === 'ModifySPNew') &&
    (row.ModifyFunction === 'Set' || row.SetValue !== undefined || row.SetMaxSPRatio !== undefined)
  )
    return 'SetEnergy';
  if (
    row.$type === PREFIX + 'DamageByAttackProperty' &&
    row.AttackProperty?.StanceValue !== undefined
  )
    return 'AttackStance';
  return operation;
}

export function fixedResource(raw: unknown, read: ResourceRead): DecimalString | undefined {
  const amount = read(raw);
  return amount && 'fixed' in amount && !amount.scaling ? amount.fixed : undefined;
}

const nonnegative = (value: DecimalString | undefined): value is DecimalString =>
  value !== undefined && compareDecimals(value, ZERO) >= 0;
const positive = (value: DecimalString | undefined): value is DecimalString =>
  value !== undefined && compareDecimals(value, ZERO) > 0;

function boundedRatio(value: DecimalString | undefined): value is DecimalString {
  return nonnegative(value) && compareDecimals(value, ONE) <= 0;
}

function amountWithScaling<S extends EnemyResourceAmount['scaling'] & string>(
  scaling: S,
  ratio: DecimalString | undefined,
  fixed: DecimalString | undefined
): EnemyResourceAmount<S> | undefined {
  if (!positive(ratio)) return undefined;
  return {
    scaling,
    ratio,
    ...(fixed !== undefined && compareDecimals(fixed, ZERO) !== 0 ? { fixed } : {})
  };
}

export function readEnemyHealing(
  row: Raw,
  read: ResourceRead,
  applierIsCaster = true
): EnemyResourceAmount<EnemyHealingScaling> | undefined {
  if (
    row.AliveOnly === false ||
    row.IsHealRallyHP ||
    (row.HealerTargetType !== undefined && targetAlias(row.HealerTargetType) !== 'Caster')
  )
    return undefined;
  const fixed = fixedResource(row.ModifyValue, read);
  if (row.FormulaType === 'HealByBaseValue') {
    if (row.HealPercentage !== undefined) return undefined;
    if (positive(fixed)) return { fixed };
    const value = read(row.ModifyValue);
    if (
      value &&
      'scaling' in value &&
      (value.scaling === 'caster-max-hp' ||
        value.scaling === 'target-max-hp' ||
        value.scaling === 'target-lost-hp') &&
      (value.scaling !== 'caster-max-hp' || applierIsCaster) &&
      positive(value.ratio)
    )
      return { ...value, scaling: value.scaling };
    return undefined;
  }
  if (row.ModifyValue !== undefined && fixed === undefined) return undefined;
  let scaling: EnemyHealingScaling;
  switch (row.FormulaType) {
    case 'HealByHealerMaxHP':
      if (!applierIsCaster) return undefined;
      scaling = 'caster-max-hp';
      break;
    case 'HealByTargetMaxHP':
      scaling = 'target-max-hp';
      break;
    case 'HealByTargetLostHP':
      scaling = 'target-lost-hp';
      break;
    default:
      return undefined;
  }
  return amountWithScaling(scaling, fixedResource(row.HealPercentage, read), fixed);
}

const shieldScalings = new Map<string, EnemyResourceAmount['scaling']>([
  ['ShieldByCasterMaxHP', 'caster-max-hp'],
  ['ShieldByCasterDefence', 'caster-defence'],
  ['ShieldByTargetMaxHP', 'target-max-hp'],
  ['ShieldByTargetDefence', 'target-defence']
]);

function readShield(row: Raw, read: ResourceRead, applierIsCaster: boolean | undefined) {
  if (row.FormulaType === undefined) {
    if (row.ShieldPercentage !== undefined) return undefined;
    const amount = read(row.ShieldValue);
    if (!amount || 'players' in amount || 'totalRatio' in amount) return undefined;
    return amount.scaling
      ? positive(amount.ratio)
        ? amount
        : undefined
      : positive(amount.fixed)
        ? amount
        : undefined;
  }
  const scaling = shieldScalings.get(row.FormulaType);
  if (!scaling || (scaling.startsWith('caster-') && !applierIsCaster)) return undefined;
  const fixed = fixedResource(row.ShieldValue, read);
  if (row.ShieldValue !== undefined && fixed === undefined) return undefined;
  return amountWithScaling(scaling, fixedResource(row.ShieldPercentage, read), fixed);
}

// Audit the input shape before applying publication rules.
const numericInputs = new Map<string, string[]>([
  ['DamageStance', ['StanceValue']],
  ['ReduceStanceRatio', ['ReduceValue']],
  ['InitShield', ['ShieldValue', 'ShieldPercentage']],
  ['ModifyShield', ['FormulaValue']],
  ['ModifyShieldMax', ['FormulaValue']],
  ['HealHP', ['HealPercentage', 'ModifyValue']],
  ['LoseHP', ['DamageValue', 'Floor']],
  ['LoseHPByRatio', ['Ratio', 'Floor']],
  ['SetHP', ['ModifyRatio', 'ModifyValue']],
  ['ModifySP', ['ModifyValue']],
  [
    'ModifySPNew',
    [
      'SetValue',
      'SetMaxSPRatio',
      'AddValue',
      'FixedAddValue',
      'AddMaxSPRatio',
      'FixedAddMaxSPRatio',
      'AddRatio',
      'FixedAddRatio'
    ]
  ],
  ['ModifyTeamBoostPoint', ['ModifyValue']],
  ['ModifyTeamBoostPointMax', ['ModifyValue']],
  ['HitDamageSplit', ['SelfSplitRatio', 'TargetSplitRatio']]
]);

export function readEnemyResource(
  row: Raw,
  read: ResourceRead,
  frame: ResourceFrame,
  audit?: ResourceAudit
): Fact | undefined {
  const operation = resourceOperation(row);
  if (!operation) return undefined;
  const auditOperation = resourceAuditOperation(row) ?? operation;
  audit?.(auditOperation, 'candidate');
  const target = frame.target(
    operation === 'DamageStance' ? row.DefenderTargetType : row.TargetType
  );
  if (audit) {
    const inputs = numericInputs.get(operation)?.filter((key) => row[key] !== undefined);
    const endpoint =
      operation === 'HitDamageSplit'
        ? frame.target('ModifierOwnerEntity') && frame.target(row.SplitTarget)
        : (target ??
          (operation === 'ModifyTeamBoostPoint' || operation === 'ModifyTeamBoostPointMax'));
    if (
      endpoint &&
      inputs?.length &&
      inputs.every((key) => {
        const amount = read(row[key]);
        return amount !== undefined && ('fixed' in amount || 'scaling' in amount);
      })
    )
      audit(auditOperation, 'qualified');
  }
  const base = {
    ...(frame.trigger ? { trigger: frame.trigger } : {}),
    ...(frame.condition ? { condition: frame.condition } : {})
  };
  const fixed = (field: string) => fixedResource(row[field], read);
  const result = (): Fact | undefined => {
    switch (operation) {
      case 'DamageStance':
      case 'ReduceStanceRatio': {
        const raw = fixed(operation === 'DamageStance' ? 'StanceValue' : 'ReduceValue');
        const validTarget =
          target && (ENEMY_TARGETS.has(target) || (target === 'primary' && frame.enemyPrimary));
        if (!validTarget || !target || !positive(raw)) return undefined;
        if (
          row.ForceStanceDamage === true ||
          (target === 'self' &&
            row.IgnoreMuteBreak === true &&
            frame.stanceBase &&
            compareDecimals(raw, frame.stanceBase) > 0)
        ) {
          audit?.(operation, 'technical');
          return undefined;
        }
        if (operation === 'ReduceStanceRatio') {
          // Express only an explicit basis. Pinned data also contain an unqualified ReduceValue.
          const unit =
            row.RatioType === 'MaxStance'
              ? 'max-toughness-ratio'
              : row.RatioType === 'CurrentStance'
                ? 'current-toughness-ratio'
                : undefined;
          return unit && boundedRatio(raw)
            ? { ...base, kind: 'toughness', operation: 'reduce', unit, value: raw, target }
            : undefined;
        }
        const value = internalStanceToToughness(raw);
        return value === undefined
          ? undefined
          : {
              ...base,
              kind: 'toughness',
              operation: 'reduce',
              value: canonicalDecimal(value),
              unit: 'points',
              target
            };
      }
      case 'InitShield': {
        const amount = readShield(row, read, frame.applierIsCaster);
        return target && amount
          ? { ...base, kind: 'shield', operation: 'initialize', amount, target }
          : undefined;
      }
      case 'ModifyShield':
      case 'ModifyShieldMax': {
        if (
          !target ||
          !frame.allocatedShield ||
          !frame.modifierName ||
          row.ShieldModifiers?.length !== 1 ||
          row.ShieldModifiers[0] !== frame.modifierName
        )
          return undefined;
        const value = fixed('FormulaValue');
        if (row.ModifyOp === 'Set' && nonnegative(value))
          return {
            ...base,
            kind: 'shield',
            operation: operation === 'ModifyShieldMax' ? 'set-max' : 'set',
            target,
            amount: { fixed: value }
          };
        if (
          operation !== 'ModifyShield' ||
          row.ModifyOp !== 'Add' ||
          !value ||
          compareDecimals(value, ZERO) === 0
        )
          return undefined;
        return {
          ...base,
          kind: 'shield',
          operation: positive(value) ? 'increase' : 'reduce',
          target,
          amount: {
            fixed: positive(value) ? value : canonicalDecimal(multiplyDecimals([value, NEGATIVE]))
          }
        };
      }
      case 'HealHP': {
        if (!frame.trigger) return undefined;
        const amount = readEnemyHealing(row, read, frame.applierIsCaster === true);
        return target && amount
          ? {
              ...base,
              target,
              kind: 'healing',
              amount,
              ...(frame.healingPerLayer ? { perLayer: true } : {})
            }
          : undefined;
      }
      case 'LoseHP':
      case 'LoseHPByRatio': {
        if (!target) return undefined;
        const floor = fixed('Floor');
        if (row.Floor !== undefined && !nonnegative(floor)) return undefined;
        const raw = operation === 'LoseHP' ? fixed('DamageValue') : fixed('Ratio');
        const scaling =
          row.RatioType === 'MaxHP'
            ? 'target-max-hp'
            : row.RatioType === 'CurrentHP'
              ? 'target-current-hp'
              : undefined;
        const symbolic = read(row.DamageValue);
        const amount =
          operation === 'LoseHP'
            ? positive(raw)
              ? { fixed: raw }
              : symbolic && 'scaling' in symbolic && symbolic.scaling && positive(symbolic.ratio)
                ? symbolic
                : undefined
            : scaling
              ? amountWithScaling(scaling, raw, undefined)
              : undefined;
        return amount
          ? {
              ...base,
              target,
              kind: 'hp',
              operation: 'lose',
              amount,
              ...(positive(floor) ? { floor } : {}),
              ...(row.ConsumeShield === true ? { consumesShield: true } : {})
            }
          : undefined;
      }
      case 'SetHP': {
        if (
          !target ||
          row.ShowText === false ||
          frame.phaseTransition ||
          (row.ModifyRatio === undefined) === (row.ModifyValue === undefined)
        ) {
          if (row.ShowText === false || frame.phaseTransition) audit?.(operation, 'technical');
          return undefined;
        }
        const ratio = fixed('ModifyRatio');
        const value = fixed('ModifyValue');
        const amount =
          boundedRatio(ratio) && positive(ratio)
            ? amountWithScaling('target-max-hp', ratio, undefined)
            : positive(value) && compareDecimals(value, ONE) > 0
              ? { fixed: value }
              : undefined;
        return amount ? { ...base, target, kind: 'hp', operation: 'set', amount } : undefined;
      }
      case 'ModifySP':
      case 'ModifySPNew': {
        if (!frame.trigger) return undefined;
        const ordinary =
          target === 'player-team' || target === 'all' || target === 'selected-players'
            ? 'all'
            : frame.playerPrimary && (target === 'primary' || target === 'adjacent')
              ? target
              : undefined;
        if (!target || !ordinary) return undefined;
        const [change] = normalizedEnergyChange(row, ordinary, (field) =>
          fixedResource(field, read)
        );
        return (
          change && {
            ...base,
            target,
            kind: 'energy',
            operation: change.kind,
            value: change.value,
            unit: change.unit
          }
        );
      }
      case 'ModifyTeamBoostPoint':
      case 'ModifyTeamBoostPointMax': {
        if (frame.phaseTransition || row.IsSilence === true || row.TargetType !== undefined) {
          audit?.(operation, 'technical');
          return undefined;
        }
        const value = fixed('ModifyValue');
        if (value === undefined || !/^-?\d+$/.test(value)) return undefined;
        const sign = compareDecimals(value, ZERO);
        const capacity = operation === 'ModifyTeamBoostPointMax';
        const kind =
          row.ModifyFunction === 'Set' && sign >= 0 && (!capacity || row.ShowText === true)
            ? capacity
              ? 'set-max'
              : 'set'
            : row.ModifyFunction === 'Add' && sign !== 0
              ? capacity
                ? sign > 0
                  ? 'increase-max'
                  : 'reduce-max'
                : sign > 0
                  ? 'recovery'
                  : 'reduction'
              : undefined;
        return (
          kind && {
            ...base,
            kind: 'skill-points',
            operation: kind,
            target: 'player-team',
            value: sign >= 0 ? value : canonicalDecimal(multiplyDecimals([value, NEGATIVE]))
          }
        );
      }
      case 'HitDamageSplit': {
        const owner = frame.target('ModifierOwnerEntity');
        const recipient = frame.target(row.SplitTarget);
        const ratio = fixed('TargetSplitRatio');
        const retained = fixed('SelfSplitRatio');
        if (
          frame.trigger !== 'when-hit' ||
          !owner ||
          !recipient ||
          !boundedRatio(ratio) ||
          !positive(ratio) ||
          !boundedRatio(retained) ||
          compareDecimals(addDecimals([ratio, retained]), ONE) !== 0
        )
          return undefined;
        return { ...base, kind: 'damage-transfer', target: owner, recipient, ratio };
      }
      case 'StackBoostPointDirty':
        audit?.(operation, 'technical');
        return undefined;
      default:
        return undefined;
    }
  };
  const fact = result();
  audit?.(auditOperation, fact ? 'resolved' : 'unresolved');
  return fact;
}

export function plainPlayerGroup(value: unknown) {
  const alias = targetAlias(value);
  const raw = asTaskRecord(value);
  return (
    (alias === 'AllEnemy' || alias === 'AllLightTeam') &&
    (!raw ||
      (Object.keys(raw).every((key) => key === 'Alias' || key === '$type') &&
        (raw.$type === undefined || raw.$type === PREFIX + 'TargetAlias')))
  );
}
