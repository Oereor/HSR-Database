import { canonicalDecimal, compareDecimals, parseDecimal } from './decimal.js';
import type { DecimalString } from '../../src/lib/domain/endgame.js';
import type { ElementType } from '../../src/lib/domain/elements.js';
import type { EnemySkillResourceFact } from '../../src/lib/domain/types.js';
import { isPeriodicAttack } from './enemy-skill-periodic.js';
import { asTaskRecord, targetAlias, type EnemyTaskRaw as Raw } from './enemy-skill-tasks.js';
import { decodePostfix, dynamicKeyHash } from './static-postfix.js';

const PREFIX = 'RPG.GameCore.';
const RATIO_KEY = 'DOT_TriggerRatio';
const RATIO_HASH = dynamicKeyHash(RATIO_KEY);
const ZERO = parseDecimal('0');
const DAMAGE_FIELDS = [
  'DamagePercentage',
  'DamageValue',
  'ExtraDamagePercentage',
  'DefenceDamagePercentage',
  'BreakDamagePercentage'
] as const;
const PRESENTATION_TASKS = new Set([
  PREFIX + 'TriggerEffect',
  PREFIX + 'WaitSecond',
  PREFIX + 'ModifierAttachEffect'
]);
const PREPARATION_TASKS = new Set([
  PREFIX + 'SetDynamicValueByModifierValue',
  PREFIX + 'SetDynamicValueByProperty',
  PREFIX + 'PredicateTaskList'
]);

const filterElements = new Map<string, ElementType>([
  ['STAT_DOT_Electric', 'Lightning'],
  ['STAT_DOT_Poison', 'Wind'],
  ['STAT_DOT_Burn', 'Fire'],
  ['STAT_DOT_Bleed', 'Physical']
]);

function damageTerms(value: unknown, removeMultiplier: boolean): string[] | undefined {
  const expr = asTaskRecord(value);
  if (expr?.IsDynamic !== true) return;
  const decoded = decodePostfix(expr.PostfixExpr);
  if ('reason' in decoded) return;
  if (decoded.instructions.some((step) => !['fixed', 'read', 'multiply'].includes(step.kind)))
    return;
  const terms = decoded.instructions.flatMap((step) => {
    if (step.kind === 'read') return ['read:' + step.hash];
    if (step.kind === 'fixed') return ['fixed:' + canonicalDecimal(step.value)];
    return [];
  });
  const eventTerm = 'read:' + RATIO_HASH;
  const count = terms.filter((term) => term === eventTerm).length;
  if (count !== Number(removeMultiplier)) return;
  return terms.filter((term) => term !== eventTerm).sort();
}

const provedReceivers = new WeakMap<Raw, boolean>();
export function provesDotDispatch(modifier: Raw): boolean {
  const cached = provedReceivers.get(modifier);
  if (cached !== undefined) return cached;
  function oneHit(event: string) {
    const callbacks: Raw[] = (modifier._CallbackList ?? []).filter(
      (row: Raw) => row.Event === event
    );
    if (callbacks.length !== 1 || callbacks[0].Predicate !== undefined) return;
    const tasks: Raw[] = (callbacks[0].CallbackConfig ?? []).filter(
      (task: Raw) => !PRESENTATION_TASKS.has(task.$type)
    );
    const hit = tasks.at(-1);
    const preparation = tasks.slice(0, -1);
    if (
      hit &&
      isPeriodicAttack(hit) &&
      preparation.every((task) => PREPARATION_TASKS.has(task.$type))
    )
      return { hit, preparation };
  }
  const normal = oneHit('OnPhase1');
  const immediate = oneHit('OnCustomEvent');
  let proven = false;
  if (
    normal &&
    immediate &&
    JSON.stringify(normal.preparation) === JSON.stringify(immediate.preparation) &&
    modifier.UseSnapshotEntity === true &&
    modifier.BehaviorFlagList?.includes('STAT_DOT') &&
    modifier.DynamicValues?.Floats?.[String(RATIO_HASH)]?.ReadInfo?.Type === 'None' &&
    [normal.hit, immediate.hit].every(
      (row) => !row.OverrideAttacker && !row.OverrideDamagePropertySource
    )
  ) {
    const left = normal.hit.AttackProperty;
    const right = immediate.hit.AttackProperty;
    const fields = new Set([...Object.keys(left), ...Object.keys(right)]);
    let hasDamage = false;
    proven =
      [...fields].every((field) => {
        if (!(DAMAGE_FIELDS as readonly string[]).includes(field))
          return JSON.stringify(left[field]) === JSON.stringify(right[field]);
        const previous = damageTerms(left[field], false);
        const dispatched = damageTerms(right[field], true);
        if (!previous?.length || !dispatched?.length) return false;
        hasDamage = true;
        return JSON.stringify(previous) === JSON.stringify(dispatched);
      }) && hasDamage;
  }
  provedReceivers.set(modifier, proven);
  return proven;
}

export function dotDispatchFilters(definitions: Iterable<Raw>): ReadonlySet<string> {
  const flags = new Set<string>();
  for (const definition of definitions) {
    if (!provesDotDispatch(definition)) continue;
    for (const flag of definition.BehaviorFlagList)
      if (flag === 'STAT_DOT' || filterElements.has(flag)) flags.add(flag);
  }
  return flags;
}

export function selectedDotFilter(row: Raw): string | undefined {
  const predicate = asTaskRecord(row.Predicate);
  const flag = predicate?.Flag;
  if (
    !predicate ||
    predicate.$type !== PREFIX + 'ByContainBehaviorFlag' ||
    targetAlias(predicate.TargetType) !== 'ParamEntity' ||
    Object.keys(predicate).some((key) => !['$type', 'TargetType', 'Flag'].includes(key)) ||
    (flag !== 'STAT_DOT' && !filterElements.has(flag))
  )
    return;
  return flag;
}

export function dotTrigger(
  row: Raw,
  target: EnemySkillResourceFact['target'] | undefined,
  filter: string | undefined,
  proved: ReadonlySet<string> | undefined,
  read: (value: unknown) => DecimalString | undefined
): EnemySkillResourceFact | undefined {
  const event = asTaskRecord(row.EventType);
  if (
    row.$type !== PREFIX + 'TriggerModifierCustomEvent' ||
    row.DynamicKey !== RATIO_KEY ||
    event?.EnumIndex !== 4 ||
    String(event.Value) !== '1' ||
    Object.keys(event).length !== 2 ||
    Object.keys(row).some(
      (key) => !['$type', 'TargetType', 'EventType', 'DynamicKey', 'Value'].includes(key)
    ) ||
    targetAlias(row.TargetType) !== 'ParamEntity' ||
    target !== 'selected-players' ||
    !filter ||
    !proved?.has(filter)
  )
    return;
  const ratio = read(row.Value);
  if (ratio === undefined || compareDecimals(ratio, ZERO) <= 0) return;
  const element = filterElements.get(filter);
  return {
    kind: 'dot-trigger',
    target,
    count: 1,
    ratio: canonicalDecimal(ratio),
    ...(element ? { element } : {})
  };
}
