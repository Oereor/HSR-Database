import { isElementType, normalizeElementType } from '../../src/lib/domain/elements.js';
import type { DecimalString } from '../../src/lib/domain/endgame.js';
import type {
  EnemyPeriodicDamageScaling,
  EnemyPeriodicGranularity,
  EnemyStatusPeriodicDamage
} from '../../src/lib/domain/types.js';
import { canonicalDecimal, compareDecimals, decimalEquals, parseDecimal } from './decimal.js';
import type { ModifierArgumentReader } from './enemy-skill-modifiers.js';
import {
  abilityTaskTree,
  asTaskRecord,
  targetAlias,
  visitTasks,
  type EnemyTaskRaw as Raw
} from './enemy-skill-tasks.js';
import { decodePostfix, dynamicKeyHash } from './static-postfix.js';

const PREFIX = 'RPG.GameCore.';
const ZERO = parseDecimal('0');

export function layerProduct(value: Raw | undefined, symbol: number) {
  if (value?.IsDynamic !== true) return false;
  const decoded = decodePostfix(value.PostfixExpr);
  return (
    'instructions' in decoded &&
    decoded.instructions.every(
      ({ kind }) => kind === 'read' || kind === 'fixed' || kind === 'multiply'
    ) &&
    decoded.instructions.filter((entry) => entry.kind === 'read' && entry.hash === symbol)
      .length === 1
  );
}

type Writes = { hashes: Set<number>; opaque: boolean; unknownKey: boolean };
const writesByScope = new WeakMap<Raw, Writes>();

function writesInScope(scope: Raw): Writes {
  const cached = writesByScope.get(scope);
  if (cached) return cached;
  const writes: Writes = { hashes: new Set(), opaque: false, unknownKey: false };
  visitTasks(
    abilityTaskTree(scope),
    (row) => {
      const type = String(row.$type).replace(PREFIX, '');
      if (
        /^(?:Remodifier|InfectModifier|Include.*TaskListTemplate|Trigger.*TaskListTemplate|TriggerAbility)$/.test(
          type
        )
      ) {
        writes.opaque = true;
        return;
      }
      if (
        !/^(?:Set|Modify|Reset|Clear|Add|Remove|Define)DynamicValue|^(?:SetModifierDynamicValue|TriggerModifierCustomEvent)$/.test(
          type
        )
      )
        return;
      const key: unknown = row.DynamicKey ?? row.Key;
      const name = typeof key === 'string' ? key : asTaskRecord(key)?.Value;
      if (typeof name === 'string' && /^[\x20-\x7e]+$/.test(name))
        writes.hashes.add(dynamicKeyHash(name));
      else writes.unknownKey = true;
    },
    false,
    !Object.hasOwn(scope, '_CallbackList')
  );
  writesByScope.set(scope, writes);
  return writes;
}

/** The only default considered here is an unwritten fixed addend in a bound ordinary DoT. */
function omittedFixedSlot(
  value: Raw | undefined,
  layer: number | undefined,
  definition: Raw,
  parameters: ModifierArgumentReader<DecimalString>,
  externalWrites: ReadonlySet<number | undefined>
): number | undefined {
  if (value?.IsDynamic !== true || !definition.BehaviorFlagList?.includes('STAT_DOT')) return;
  const decoded = decodePostfix(value.PostfixExpr);
  if ('reason' in decoded) return;
  const steps = decoded.instructions;
  const reads = steps.filter((instruction) => instruction.kind === 'read');
  if (steps.length !== 1 && !(layer !== undefined && layerProduct(value, layer))) return;
  const slots = reads.filter(({ hash }) => hash !== layer);
  if (slots.length !== 1 || steps.some(({ kind }) => !['read', 'multiply'].includes(kind))) return;
  const [{ hash }] = slots;
  if (
    parameters.origin(hash) !== 'omitted' ||
    externalWrites.has(hash) ||
    externalWrites.has(undefined)
  )
    return;
  const writes = writesInScope(definition);
  return !writes.opaque && !writes.unknownKey && !writes.hashes.has(hash) ? hash : undefined;
}

/** Visits admitted lexical Ability scopes, including their local and resolved Modifier definitions. */
export function externalDotWrites(
  scopes: Iterable<Raw>,
  lookup: (ability: Raw, row: Raw) => Raw | undefined
): ReadonlySet<number | undefined> {
  const hashes = new Set<number | undefined>();
  const visited = new Set<Raw>();
  function scan(scope: Raw, ability: Raw, depth: number) {
    if (visited.has(scope)) return;
    if (depth >= 32) {
      hashes.add(undefined);
      return;
    }
    visited.add(scope);
    const writes = writesInScope(scope);
    for (const hash of writes.hashes) hashes.add(hash);
    if (writes.unknownKey) hashes.add(undefined);
    visitTasks(
      abilityTaskTree(scope),
      (row) => {
        if (
          row.$type !== PREFIX + 'AddModifier' &&
          row.$type !== PREFIX + 'TriggerModifierCustomEvent'
        )
          return;
        const definition = lookup(ability, row);
        if (definition) scan(definition, ability, depth + 1);
      },
      false,
      !Object.hasOwn(scope, '_CallbackList')
    );
  }
  for (const scope of scopes) scan(scope, scope, 0);
  return hashes;
}

const mainFormula = new Map<string | undefined, EnemyPeriodicDamageScaling>([
  [undefined, 'applier-attack'],
  ['ByAttack', 'applier-attack'],
  ['ByMaxHP', 'applier-max-hp'],
  ['ByDefenderMaxHP', 'target-max-hp'],
  ['ByDefence', 'applier-defence']
]);

export function isPeriodicAttack(row: Raw) {
  return (
    row.$type === PREFIX + 'DamageByAttackProperty' &&
    row.AttackProperty?.AttackType === 'DOT' &&
    targetAlias(row.TargetType) === 'ModifierOwnerEntity'
  );
}

type PeriodicRead = (value: unknown, symbol?: number) => DecimalString | undefined;

export function periodicDamage(
  row: Raw,
  resolve: PeriodicRead,
  symbol: number | undefined,
  max: number | undefined,
  definition: Raw,
  parameters: ModifierArgumentReader<DecimalString>,
  externalWrites: () => ReadonlySet<number | undefined>,
  diagnostic: (reason: string) => void,
  keepStatus: () => void
): EnemyStatusPeriodicDamage | undefined {
  if (!isPeriodicAttack(row)) return;
  const data = row.AttackProperty;
  const element = normalizeElementType(data.DamageType?.DamageType);
  const scaling = mainFormula.get(data.FormulaType);
  const pureFixed = data.FinalFormulaType === 'ByPureDamage' && data.DamagePercentage === undefined;
  const extraDefence =
    data.ExtraFormulaType === 'ByDefence' && data.ExtraDamagePercentage !== undefined;
  if (
    !isElementType(element) ||
    row.OverrideAttacker ||
    row.OverrideDamagePropertySource ||
    data.OverrideAttacker ||
    data.OverrideDamagePropertySource ||
    !scaling ||
    (!pureFixed && ![undefined, 'ByBaseDamage'].includes(data.FinalFormulaType)) ||
    (!extraDefence &&
      (data.ExtraFormulaType !== undefined || data.ExtraDamagePercentage !== undefined)) ||
    (pureFixed && extraDefence) ||
    data.HitSplitRatio !== undefined ||
    data.BreakDamagePercentage !== undefined ||
    data.DefenceDamagePercentage !== undefined
  ) {
    diagnostic('modifier-periodic-formula');
    return;
  }

  function term(value: Raw | undefined) {
    if (value === undefined) return { value: ZERO, granularity: 'per-tick' as const };
    const layer = symbol !== undefined && layerProduct(value, symbol) ? symbol : undefined;
    const number = resolve(value, layer);
    if (number === undefined || compareDecimals(number, ZERO) < 0) return;
    const granularity: EnemyPeriodicGranularity =
      layer !== undefined && max !== 1 ? 'per-layer' : 'per-tick';
    return { value: canonicalDecimal(number), granularity };
  }

  const ratio = term(data.DamagePercentage);
  if (!ratio) {
    diagnostic('modifier-periodic-ratio');
    return;
  }
  if (
    !extraDefence &&
    scaling === 'applier-attack' &&
    data.FinalFormulaType === undefined &&
    !decimalEquals(ratio.value, ZERO)
  )
    keepStatus();
  const extra = term(data.ExtraDamagePercentage);
  if (!extra) {
    diagnostic('modifier-periodic-defence-unknown');
    return;
  }
  let fixed = term(data.DamageValue);
  if (
    !fixed &&
    !pureFixed &&
    omittedFixedSlot(data.DamageValue, symbol, definition, parameters, externalWrites()) !==
      undefined
  ) {
    diagnostic('modifier-periodic-assumed-default-zero');
    fixed = { value: ZERO, granularity: 'per-tick' };
  }
  if (!fixed) {
    diagnostic('modifier-periodic-fixed-unknown');
    return;
  }
  const hasFixed = !decimalEquals(fixed.value, ZERO);
  if (!decimalEquals(ratio.value, ZERO)) {
    return {
      element,
      scaling,
      ratio: ratio.value,
      granularity: ratio.granularity,
      ...(hasFixed
        ? {
            fixed: fixed.value,
            ...(fixed.granularity !== ratio.granularity
              ? { fixedGranularity: fixed.granularity }
              : {})
          }
        : {}),
      ...(!decimalEquals(extra.value, ZERO)
        ? {
            extra: {
              scaling: 'applier-defence',
              ratio: extra.value,
              granularity: extra.granularity
            }
          }
        : {})
    };
  }
  if (!decimalEquals(extra.value, ZERO)) {
    return {
      element,
      scaling: 'applier-defence',
      ratio: extra.value,
      granularity: extra.granularity,
      ...(hasFixed
        ? {
            fixed: fixed.value,
            ...(fixed.granularity !== extra.granularity
              ? { fixedGranularity: fixed.granularity }
              : {})
          }
        : {})
    };
  }
  if (hasFixed) return { element, granularity: fixed.granularity, fixed: fixed.value };
}

/**
 * Accept the two-arm clamp whose threshold is the capped attack amount divided by
 * the HP coefficient, and whose result is consumed unchanged by the periodic hit.
 */
export function cappedPeriodicDamage(
  row: Raw,
  preceding: readonly Raw[],
  layer: number | undefined,
  max: number | undefined,
  readHash: (hash: number) => DecimalString | undefined
): EnemyStatusPeriodicDamage | undefined {
  if (!isPeriodicAttack(row) || layer === undefined || preceding.length < 3) return;
  const data = row.AttackProperty;
  if (
    row.OverrideAttacker ||
    row.OverrideDamagePropertySource ||
    Object.keys(data).some(
      (key) => !['$type', 'DamageType', 'DamageValue', 'AttackType'].includes(key)
    )
  )
    return;
  const element = normalizeElementType(data.DamageType?.DamageType);
  if (!isElementType(element)) return;
  const [targetHp, sourceAttack, clamp] = preceding.slice(-3);
  if (
    preceding
      .slice(0, -3)
      .some((task) => ![PREFIX + 'TriggerEffect', PREFIX + 'WaitSecond'].includes(task.$type))
  )
    return;
  function propertyKey(task: Raw, owner: string, property: string) {
    if (
      task.$type !== PREFIX + 'SetDynamicValueByProperty' ||
      task.Value !== property ||
      targetAlias(task.ReadTargetType) !== owner ||
      typeof task.DynamicKey !== 'string' ||
      task.TargetType !== undefined ||
      task.ContextScope !== undefined
    )
      return;
    return dynamicKeyHash(task.DynamicKey);
  }
  const hpHash = propertyKey(targetHp, 'ModifierOwnerEntity', 'MaxHP');
  const attackHash = propertyKey(sourceAttack, 'SnapshotPropertyEntity', 'Attack');
  const predicate = asTaskRecord(clamp.Predicate);
  if (
    hpHash === undefined ||
    attackHash === undefined ||
    clamp.$type !== PREFIX + 'PredicateTaskList' ||
    !predicate ||
    predicate.$type !== PREFIX + 'ByCompareDynamicValue' ||
    predicate.CompareType !== 'GreaterEqual' ||
    predicate.Inverse ||
    predicate.ContextScope !== undefined ||
    predicate.TargetType !== undefined ||
    asTaskRecord(predicate.DynamicKey)?.Value !== targetHp.DynamicKey
  )
    return;
  function formula(value: unknown, kinds: string) {
    const field = asTaskRecord(value);
    if (field?.IsDynamic !== true) return;
    const decoded = decodePostfix(field.PostfixExpr);
    if (
      'instructions' in decoded &&
      decoded.instructions.map(({ kind }) => kind).join(' ') === kinds
    )
      return decoded.instructions.flatMap((step) => (step.kind === 'read' ? [step.hash] : []));
  }
  function writtenProduct(list: unknown) {
    if (!Array.isArray(list) || list.length !== 1) return;
    const [task] = list;
    if (
      task.$type !== PREFIX + 'SetDynamicValue' ||
      task.TargetType !== undefined ||
      task.ContextScope !== undefined
    )
      return;
    const key = asTaskRecord(task.DynamicKey)?.Value;
    const product = formula(task.Value, 'read read multiply');
    if (typeof key === 'string' && product) return { hash: dynamicKeyHash(key), product };
  }
  const threshold = formula(predicate.CompareValue, 'read read multiply read divide');
  const upper = writtenProduct(clamp.SuccessTaskList);
  const proportional = writtenProduct(clamp.FailedTaskList);
  const final = formula(data.DamageValue, 'read read multiply');
  if (
    !threshold ||
    !upper ||
    !proportional ||
    !final ||
    upper.hash !== proportional.hash ||
    !final.includes(upper.hash) ||
    !final.includes(layer) ||
    !threshold.slice(0, 2).includes(attackHash) ||
    !proportional.product.includes(hpHash) ||
    !upper.product.includes(attackHash)
  )
    return;
  const capHash = upper.product.find((hash) => hash !== attackHash);
  const ratioHash = proportional.product.find((hash) => hash !== hpHash);
  if (
    capHash === undefined ||
    ratioHash === undefined ||
    !threshold.slice(0, 2).includes(capHash) ||
    threshold[2] !== ratioHash ||
    [upper.hash, layer, hpHash, attackHash, capHash, ratioHash].some(
      (hash, index, all) => all.indexOf(hash) !== index
    )
  )
    return;
  const cap = readHash(capHash);
  const ratio = readHash(ratioHash);
  if (
    cap === undefined ||
    ratio === undefined ||
    compareDecimals(cap, ZERO) <= 0 ||
    compareDecimals(ratio, ZERO) <= 0
  )
    return;
  const granularity = max === 1 ? 'per-tick' : 'per-layer';
  return {
    element,
    scaling: 'target-max-hp',
    ratio: canonicalDecimal(ratio),
    granularity,
    cap: { scaling: 'applier-attack', ratio: canonicalDecimal(cap), granularity }
  };
}
