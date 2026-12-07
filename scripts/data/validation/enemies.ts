import type { DecimalString } from '../../../src/lib/domain/endgame.js';
import { ENEMY_STATUS_PROPERTIES } from '../../../src/lib/domain/types.js';
import { isElementType } from '../../../src/lib/domain/elements.js';
import { decimalEquals } from '../../../src/lib/domain/decimal.js';
import { enemyDetailHref } from '../../../src/lib/domain/enemy-view.js';
import type {
  Enemy,
  EnemyCatalogEntry,
  EnemySkillBounceHit,
  EnemySkillDetail,
  MonsterVariant
} from '../../../src/lib/domain/types.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[1-9]\d*$/.test(value);
const isDecimal = (value: unknown): value is DecimalString =>
  typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value);
const ZERO = '0' as DecimalString;
const isName = (value: unknown): boolean => typeof value === 'string' && !!value.trim();
const unique = <T>(values: T[]): boolean => new Set(values).size === values.length;

const skillRawKeys = new Set([
  'SPHitBase',
  'SPHitRatio',
  'HitSplitRatio',
  'MaxLoopCount',
  'DynamicKey',
  'ContextScope',
  'PostfixExpr',
  'OpCodes',
  'DynamicHashes',
  'AttackProperty',
  'FormulaType',
  'FinalFormulaType',
  'OverrideAttacker',
  'DamagePercentage',
  'HealPercentage',
  'HealerTargetType',
  'AddNormalizedValue',
  'AbilityList',
  'OnStart',
  'TaskList',
  'Predicate',
  'TargetType',
  '$type',
  'ModifierName',
  'SkillTriggerKey',
  'OverrideSkillParams',
  'ParamList',
  'diagnostics'
]);
const energyTargets = new Set(['primary', 'adjacent', 'all', 'each-swept']);
const damageTargets = new Set([
  ...energyTargets,
  'enemy-side',
  'marked',
  'other-marked',
  'self',
  'selected'
]);
const effectTargets = new Set([
  'self',
  'primary',
  'adjacent',
  'primary-and-adjacent',
  'all',
  'player-team',
  'enemy-team',
  'other-enemies',
  'summons',
  'selected-enemies'
]);
const hpScaling = new Set(['caster-max-hp', 'target-max-hp']);
const healingScaling = new Set([...hpScaling, 'target-lost-hp']);
const shieldScaling = new Set([...hpScaling, 'caster-defence', 'target-defence']);
const hpResourceScaling = new Set([...hpScaling, 'target-current-hp']);
const numericDetailValidators = {
  hitEnergy: isHitEnergy,
  energyChanges: isEnergyChanges,
  damage: isDamage,
  applications: isApplications,
  actionShifts: isActionShifts,
  healing: isHealing,
  resources: isResources,
  bounce: isBounce,
  statusEffects: isStatusEffects
} satisfies Record<keyof EnemySkillDetail, (value: unknown) => boolean>;
const numericDetailFields = Object.keys(numericDetailValidators);

function containsRawSkillField(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsRawSkillField);
  return (
    isRecord(value) &&
    Object.entries(value).some(
      ([key, child]) => skillRawKeys.has(key) || containsRawSkillField(child)
    )
  );
}

function exactFields(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return (
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
  );
}

function positiveDecimal(value: unknown): boolean {
  return typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value) && /[1-9]/.test(value);
}

function optionalFields(
  row: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[]
): boolean {
  return (
    required.every((key) => Object.hasOwn(row, key)) &&
    Object.keys(row).every((key) => required.includes(key) || optional.includes(key))
  );
}

function isDistinctNumericRows(
  value: unknown,
  validate: (row: Record<string, unknown>) => boolean,
  identity: (row: Record<string, unknown>) => unknown[]
): boolean {
  return (
    Array.isArray(value) &&
    !!value.length &&
    value.every((row) => isRecord(row) && validate(row)) &&
    unique(value.map((row) => JSON.stringify(identity(row))))
  );
}

function isDamage(value: unknown): boolean {
  return isDistinctNumericRows(
    value,
    (row) => {
      const { target, scaling, granularity, multipliers } = row;
      return (
        optionalFields(row, ['multipliers', 'scaling'], ['target', 'granularity']) &&
        (target === undefined || (typeof target === 'string' && damageTargets.has(target))) &&
        (scaling === 'attack' || (typeof scaling === 'string' && hpScaling.has(scaling))) &&
        (granularity === undefined || granularity === 'per-hit') &&
        Array.isArray(multipliers) &&
        !!multipliers.length &&
        multipliers.every((ratio) => isDecimal(ratio) && !ratio.startsWith('-')) &&
        !multipliers.some((ratio, index) =>
          multipliers.slice(0, index).some((prior) => decimalEquals(prior, ratio))
        )
      );
    },
    ({ target, scaling, granularity }) => [target, scaling, granularity]
  );
}

function isApplications(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    !!value.length &&
    value.every((row) => {
      if (!isRecord(row) || !optionalFields(row, ['baseChance'], ['statusId', 'target', 'name']))
        return false;
      const { baseChance, statusId, target, name } = row;
      return (
        isDecimal(baseChance) &&
        !baseChance.startsWith('-') &&
        (statusId === undefined || isId(statusId)) &&
        (target === undefined || (typeof target === 'string' && damageTargets.has(target))) &&
        (name === undefined || (statusId !== undefined && isName(name)))
      );
    })
  );
}

function isActionShifts(value: unknown): boolean {
  return isDistinctNumericRows(
    value,
    (row) =>
      optionalFields(row, ['kind', 'ratio'], ['target']) &&
      (row.kind === 'advance' || row.kind === 'delay') &&
      positiveDecimal(row.ratio) &&
      (row.target === undefined ||
        (typeof row.target === 'string' && effectTargets.has(row.target))),
    ({ kind, target, ratio }) => [kind, target, ratio]
  );
}

function isMagnitude(amount: unknown, scaling: ReadonlySet<string>, allowZero = false): boolean {
  if (!isRecord(amount)) return false;
  if (amount.scaling === undefined)
    return (
      exactFields(amount, ['fixed']) &&
      (positiveDecimal(amount.fixed) || (allowZero && amount.fixed === ZERO))
    );
  return (
    optionalFields(amount, ['scaling', 'ratio'], ['fixed']) &&
    typeof amount.scaling === 'string' &&
    scaling.has(amount.scaling) &&
    positiveDecimal(amount.ratio) &&
    (amount.fixed === undefined || isDecimal(amount.fixed))
  );
}

function isHealing(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((row) => {
      if (!isRecord(row)) return false;
      const { target, conditional, alternativeGroup, ...amount } = row;
      return (
        typeof target === 'string' &&
        effectTargets.has(target) &&
        (conditional === undefined || conditional === true) &&
        (alternativeGroup === undefined ||
          (conditional === true && isPositiveInteger(alternativeGroup))) &&
        isMagnitude(amount, healingScaling)
      );
    })
  );
}

function atMostOne(value: unknown) {
  return isDecimal(value) && /^(?:0(?:\.\d+)?|1(?:\.0+)?)$/.test(value);
}

function isEnergyAmount(row: Record<string, unknown>) {
  return (
    (row.unit === 'points' || row.unit === 'max-energy-ratio') &&
    (row.kind === 'set'
      ? (row.value === ZERO || positiveDecimal(row.value)) &&
        (row.unit === 'points' || atMostOne(row.value))
      : (row.kind === 'recovery' || row.kind === 'reduction') && positiveDecimal(row.value))
  );
}

function isResources(value: unknown): boolean {
  if (!Array.isArray(value) || !value.length) return false;
  const shared = new Map<number, Array<Record<string, unknown>>>();
  for (const row of value) {
    if (!isRecord(row) || row.sharedOperation === undefined) continue;
    if (typeof row.sharedOperation !== 'number' || !isPositiveInteger(row.sharedOperation))
      return false;
    const family = shared.get(row.sharedOperation) ?? [];
    family.push(row);
    shared.set(row.sharedOperation, family);
  }
  for (const family of shared.values()) {
    const self = family.find(({ target }) => target === 'self');
    const summons = family.find(({ target }) => target === 'summons');
    if (
      family.length !== 2 ||
      !self ||
      !summons ||
      JSON.stringify({ ...self, target: 'summons' }) !== JSON.stringify(summons)
    )
      return false;
  }
  return value.every((row) => {
    if (!isRecord(row)) return false;
    const { kind, target, trigger, condition, ...data } = row;
    delete data.sharedOperation;
    const alternative = data.alternativeGroup;
    if (
      alternative !== undefined &&
      (!isPositiveInteger(alternative) || !isRecord(condition) || condition.kind !== 'conditional')
    )
      return false;
    delete data.alternativeGroup;
    if (
      !isStatusTarget(target) ||
      (trigger !== undefined &&
        !['on-apply', 'on-stack', 'per-turn', 'on-expire', 'when-hit'].includes(String(trigger))) ||
      (condition !== undefined && !isStatusCondition(condition))
    )
      return false;
    const { operation } = data;
    switch (kind) {
      case 'toughness':
        return (
          exactFields(data, ['operation', 'value', 'unit']) &&
          ['reduce', 'restore', 'set'].includes(String(operation)) &&
          ['points', 'max-toughness-ratio', 'current-toughness-ratio'].includes(
            String(data.unit)
          ) &&
          (positiveDecimal(data.value) || (operation === 'set' && data.value === ZERO)) &&
          (data.unit === 'points' || atMostOne(data.value))
        );
      case 'shield':
        return (
          exactFields(data, ['operation', 'amount']) &&
          ['initialize', 'increase', 'reduce', 'set', 'set-max'].includes(String(operation)) &&
          isMagnitude(data.amount, shieldScaling, operation === 'set' || operation === 'set-max')
        );
      case 'hp':
        return (
          (operation === 'lose' || operation === 'set') &&
          optionalFields(
            data,
            ['operation', 'amount'],
            operation === 'lose' ? ['floor', 'consumesShield'] : []
          ) &&
          isMagnitude(data.amount, hpResourceScaling) &&
          (data.floor === undefined || positiveDecimal(data.floor)) &&
          (data.consumesShield === undefined || data.consumesShield === true)
        );
      case 'healing':
        return (
          optionalFields(data, ['amount'], ['perLayer']) &&
          (data.perLayer === undefined || (data.perLayer === true && trigger === 'per-turn')) &&
          isMagnitude(data.amount, healingScaling)
        );
      case 'energy':
        return (
          exactFields(data, ['operation', 'value', 'unit']) &&
          isEnergyAmount({ kind: operation, value: data.value, unit: data.unit })
        );
      case 'skill-points':
        return (
          target === 'player-team' &&
          exactFields(data, ['operation', 'value']) &&
          ['recovery', 'reduction', 'set', 'increase-max', 'reduce-max', 'set-max'].includes(
            String(operation)
          ) &&
          typeof data.value === 'string' &&
          /^(?:0|[1-9]\d*)$/.test(data.value) &&
          (data.value !== ZERO || operation === 'set' || operation === 'set-max')
        );
      case 'protection':
        return (
          exactFields(data, ['operation', 'count']) &&
          ['blocks', 'consumption', 'threshold'].includes(String(operation)) &&
          (isPositiveInteger(data.count) || (operation === 'threshold' && data.count === 0))
        );
      case 'triggered-damage':
        return (
          exactFields(data, ['ratio', 'scaling']) &&
          trigger === 'when-hit' &&
          (data.scaling === 'attack' ||
            (typeof data.scaling === 'string' && hpScaling.has(data.scaling))) &&
          positiveDecimal(data.ratio)
        );
      case 'dot-trigger':
        return (
          optionalFields(data, ['ratio', 'count'], ['element']) &&
          positiveDecimal(data.ratio) &&
          data.count === 1 &&
          (data.element === undefined || isElementType(data.element as string)) &&
          target === 'selected-players' &&
          trigger === undefined
        );
      case 'shared-damage':
        return (
          exactFields(data, ['totalRatio']) && target === 'all' && positiveDecimal(data.totalRatio)
        );
      case 'damage-transfer':
        return (
          exactFields(data, ['ratio', 'recipient']) &&
          trigger === 'when-hit' &&
          positiveDecimal(data.ratio) &&
          atMostOne(data.ratio) &&
          isStatusTarget(data.recipient)
        );
      default:
        return false;
    }
  });
}

function recordKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

const isPositiveInteger = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

function isStatusTarget(target: unknown): boolean {
  return (
    typeof target === 'string' &&
    [
      'self',
      'primary',
      'adjacent',
      'primary-and-adjacent',
      'all',
      'player-team',
      'enemy-team',
      'other-enemies',
      'summons',
      'selected-enemies',
      'selected-players'
    ].includes(target)
  );
}

function isStatusCondition(condition: unknown): boolean {
  if (!isRecord(condition)) return false;
  if (condition.kind === 'conditional') return recordKeys(condition, ['kind']);
  return (
    condition.kind === 'has-status' &&
    recordKeys(condition, ['kind', 'target', 'statusId', 'negated']) &&
    isStatusTarget(condition.target) &&
    isId(condition.statusId) &&
    typeof condition.negated === 'boolean'
  );
}

const periodicScalings = new Set([
  'applier-attack',
  'applier-defence',
  'applier-max-hp',
  'target-max-hp'
]);
const periodicGranularity = (value: unknown) => value === 'per-layer' || value === 'per-tick';

function isPeriodicDamage(row: unknown): boolean {
  if (
    !isRecord(row) ||
    !optionalFields(
      row,
      ['element', 'granularity'],
      ['scaling', 'ratio', 'fixed', 'fixedGranularity', 'extra', 'cap']
    ) ||
    !isElementType(row.element as string) ||
    !periodicGranularity(row.granularity)
  )
    return false;
  const validRatio =
    typeof row.scaling === 'string' &&
    periodicScalings.has(row.scaling) &&
    positiveDecimal(row.ratio);
  if (
    !validRatio &&
    (row.ratio !== undefined || row.scaling !== undefined || !positiveDecimal(row.fixed))
  )
    return false;
  if (row.fixed !== undefined && !positiveDecimal(row.fixed)) return false;
  if (
    row.fixedGranularity !== undefined &&
    (!validRatio ||
      row.fixed === undefined ||
      !periodicGranularity(row.fixedGranularity) ||
      row.fixedGranularity === row.granularity)
  )
    return false;
  if (row.cap !== undefined) {
    return (
      validRatio &&
      row.scaling === 'target-max-hp' &&
      row.fixed === undefined &&
      row.extra === undefined &&
      isRecord(row.cap) &&
      exactFields(row.cap, ['scaling', 'ratio', 'granularity']) &&
      row.cap.scaling === 'applier-attack' &&
      row.cap.granularity === row.granularity &&
      positiveDecimal(row.cap.ratio)
    );
  }
  return (
    row.extra === undefined ||
    (validRatio &&
      isRecord(row.extra) &&
      exactFields(row.extra, ['scaling', 'ratio', 'granularity']) &&
      row.extra.scaling === 'applier-defence' &&
      row.scaling !== row.extra.scaling &&
      positiveDecimal(row.extra.ratio) &&
      periodicGranularity(row.extra.granularity))
  );
}

function isStatusEffects(value: unknown): boolean {
  if (!Array.isArray(value) || !value.length) return false;
  const groups: string[] = [];
  for (const effect of value) {
    if (
      !isRecord(effect) ||
      !recordKeys(effect, [
        'key',
        'statusId',
        'name',
        'kind',
        'target',
        'selectionLimit',
        'condition',
        'conditionName',
        'alternative',
        'equivalentApplication',
        'baseChance',
        'properties',
        'duration',
        'periodicDamage',
        'resources',
        'layers'
      ]) ||
      typeof effect.key !== 'string' ||
      !/^s[1-9]\d*$/.test(effect.key) ||
      (effect.statusId !== undefined && !isId(effect.statusId)) ||
      (effect.name !== undefined && (!isName(effect.name) || !effect.statusId)) ||
      (effect.kind !== undefined && effect.kind !== 'mind-control') ||
      !isStatusTarget(effect.target) ||
      (effect.selectionLimit !== undefined &&
        (!isPositiveInteger(effect.selectionLimit) || effect.target !== 'selected-players')) ||
      (effect.condition !== undefined && !isStatusCondition(effect.condition)) ||
      (effect.conditionName !== undefined &&
        (!isName(effect.conditionName) ||
          !isRecord(effect.condition) ||
          effect.condition.kind !== 'has-status')) ||
      (effect.alternative !== undefined &&
        (typeof effect.alternative !== 'string' || !/^r[1-9]\d*$/.test(effect.alternative))) ||
      (effect.baseChance !== undefined &&
        (!isDecimal(effect.baseChance) || effect.baseChance.startsWith('-'))) ||
      (effect.equivalentApplication !== undefined &&
        !isPositiveInteger(effect.equivalentApplication)) ||
      (effect.resources !== undefined && !isResources(effect.resources)) ||
      (!effect.properties &&
        !effect.duration &&
        !effect.periodicDamage &&
        !effect.resources &&
        !effect.layers)
    )
      return false;
    groups.push(effect.key);
    if (
      effect.duration !== undefined &&
      (!isRecord(effect.duration) ||
        !recordKeys(effect.duration, ['turns']) ||
        !isPositiveInteger(effect.duration.turns))
    )
      return false;
    if (
      effect.layers !== undefined &&
      (!isRecord(effect.layers) ||
        !recordKeys(effect.layers, ['initial', 'max', 'perStack']) ||
        !Object.values(effect.layers).length ||
        !Object.values(effect.layers).every(isPositiveInteger) ||
        (typeof effect.layers.initial === 'number' &&
          typeof effect.layers.max === 'number' &&
          effect.layers.initial > effect.layers.max))
    )
      return false;
    if (
      effect.properties !== undefined &&
      (!Array.isArray(effect.properties) ||
        !effect.properties.length ||
        !unique(effect.properties.map((row) => JSON.stringify(row))) ||
        !effect.properties.every(
          (row) =>
            isRecord(row) &&
            recordKeys(row, ['property', 'element', 'unit', 'value', 'granularity']) &&
            ENEMY_STATUS_PROPERTIES.some((channel) => channel === row.property) &&
            (row.element === undefined ||
              (row.property === 'resistance' && isElementType(row.element as string))) &&
            ['points', 'ratio'].includes(String(row.unit)) &&
            (row.unit === 'ratio' ||
              ['attack', 'defence', 'speed', 'max-hp'].includes(String(row.property))) &&
            isDecimal(row.value) &&
            !decimalEquals(row.value, ZERO) &&
            ['status', 'per-layer'].includes(String(row.granularity))
        ))
    )
      return false;
    if (
      effect.periodicDamage !== undefined &&
      (!Array.isArray(effect.periodicDamage) ||
        !effect.periodicDamage.length ||
        !unique(effect.periodicDamage.map((row) => JSON.stringify(row))) ||
        !effect.periodicDamage.every(isPeriodicDamage))
    )
      return false;
  }
  return unique(groups);
}

function isBounceHit(value: unknown): value is EnemySkillBounceHit {
  return (
    isRecord(value) &&
    exactFields(value, ['scaling', 'ratio']) &&
    (value.scaling === 'attack' ||
      (typeof value.scaling === 'string' && hpScaling.has(value.scaling))) &&
    isDecimal(value.ratio) &&
    !value.ratio.startsWith('-')
  );
}

function isBounce(value: unknown): boolean {
  return isDistinctNumericRows(
    value,
    (row) => {
      const { attackCount, condition, damage } = row;
      return (
        optionalFields(row, ['attackCount'], ['condition', 'damage']) &&
        typeof attackCount === 'number' &&
        Number.isSafeInteger(attackCount) &&
        attackCount >= 2 &&
        attackCount <= 4097 &&
        (condition === undefined ||
          condition === 'standard' ||
          condition === 'special-action' ||
          condition === 'conditional') &&
        (damage === undefined ||
          (isRecord(damage) &&
            optionalFields(damage, ['initial'], ['subsequent']) &&
            isBounceHit(damage.initial) &&
            (damage.subsequent === undefined ||
              (isBounceHit(damage.subsequent) &&
                (damage.initial.scaling !== damage.subsequent.scaling ||
                  !decimalEquals(damage.initial.ratio, damage.subsequent.ratio))))))
      );
    },
    ({ attackCount, condition, damage }) => [attackCount, condition, damage]
  );
}

function isEnergyValue(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    exactFields(value, keys) &&
    typeof value.target === 'string' &&
    energyTargets.has(value.target) &&
    positiveDecimal(value.value)
  );
}

function isHitEnergy(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.kind === 'per-hit')
    return (
      (exactFields(value, ['kind', 'value']) && positiveDecimal(value.value)) ||
      (exactFields(value, ['kind', 'initial', 'subsequent']) &&
        positiveDecimal(value.initial) &&
        positiveDecimal(value.subsequent) &&
        value.initial !== value.subsequent)
    );
  return (
    value.kind === 'cast' &&
    exactFields(value, ['kind', 'rows']) &&
    Array.isArray(value.rows) &&
    !!value.rows.length &&
    value.rows.every((row) => isEnergyValue(row, ['target', 'value'])) &&
    unique(value.rows.map(({ target }) => target))
  );
}

function isEnergyChanges(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    !!value.length &&
    value.every(
      (change) =>
        isRecord(change) &&
        exactFields(change, ['kind', 'target', 'unit', 'value']) &&
        (change.target === 'primary' || change.target === 'adjacent' || change.target === 'all') &&
        isEnergyAmount(change)
    )
  );
}

function isEnemyCamp(value: unknown): boolean {
  return (
    isRecord(value) &&
    isId(value.id) &&
    typeof value.sortId === 'number' &&
    Number.isSafeInteger(value.sortId) &&
    value.sortId >= 0 &&
    isName(value.name)
  );
}

export function assertEnemyArtifact(value: unknown, id: string): asserts value is Enemy {
  if (!isRecord(value) || !isRecord(value.template) || !isRecord(value.template.baseStats))
    throw new Error(`Enemy ${id} has an invalid template or detail shape`);
  const { template } = value;
  const baseStats = value.template.baseStats;
  if (
    template.monsterTemplateId !== id ||
    !isName(template.name) ||
    typeof template.rank !== 'string' ||
    !isEnemyCamp(template.camp) ||
    !Object.values(baseStats).every(isDecimal) ||
    !['hp', 'attack', 'defence', 'criticalDamage'].every((key) => isDecimal(baseStats[key])) ||
    !Array.isArray(value.monsters) ||
    !value.monsters.length ||
    !Array.isArray(value.statProgressions) ||
    !Array.isArray(value.skillDefinitions) ||
    ['id', 'name', 'rank', 'description', 'weaknesses', 'defaultMonster'].some(
      (key) => key in value
    )
  )
    throw new Error(`Enemy ${id} has an invalid template or detail shape`);

  const stats = value.statProgressions;
  for (const stat of stats) {
    if (!isRecord(stat)) throw new Error(`Enemy ${id} has invalid stat progression`);
    const { minLevel, maxLevel, defaultLevel, availableLevels } = stat;
    const length = Array.isArray(availableLevels)
      ? availableLevels.length
      : Number(maxLevel) - Number(minLevel) + 1;
    if (
      typeof minLevel !== 'number' ||
      !Number.isSafeInteger(minLevel) ||
      minLevel < 1 ||
      typeof maxLevel !== 'number' ||
      !Number.isSafeInteger(maxLevel) ||
      maxLevel < minLevel ||
      typeof defaultLevel !== 'number' ||
      !Number.isSafeInteger(defaultLevel) ||
      defaultLevel < minLevel ||
      defaultLevel > maxLevel ||
      (availableLevels !== undefined &&
        (!Array.isArray(availableLevels) ||
          availableLevels[0] !== minLevel ||
          availableLevels.at(-1) !== maxLevel ||
          !availableLevels.includes(defaultLevel) ||
          availableLevels.some(
            (level, index) =>
              !Number.isSafeInteger(level) || (index > 0 && level <= availableLevels[index - 1])
          ))) ||
      !['hp', 'attack', 'defence', 'speed', 'toughness', 'effectHit', 'effectResistance'].every(
        (key) => {
          const series = stat[key];
          return (
            Array.isArray(series) &&
            series.length === length &&
            series.every((entry) => entry === null || isDecimal(entry))
          );
        }
      )
    )
      throw new Error(`Enemy ${id} has invalid stat progression`);
  }

  const definitionIds = value.skillDefinitions.map((skill) => {
    if (
      !isRecord(skill) ||
      !isId(skill.id) ||
      !isName(skill.name) ||
      !isName(skill.description) ||
      !Array.isArray(skill.phases) ||
      !Array.isArray(skill.extraEffects) ||
      'detail' in skill ||
      numericDetailFields.some((field) => field in skill) ||
      containsRawSkillField(skill)
    )
      throw new Error(`Enemy ${id} has an invalid shared skill definition`);
    return skill.id;
  });
  const definitions = new Set(definitionIds);
  const monsterIds = new Set<string>();
  const referencedStats = new Set<number>();
  const referencedSkills = new Set<string>();
  for (const monster of value.monsters) {
    if (
      !isRecord(monster) ||
      !isId(monster.monsterId) ||
      monsterIds.has(monster.monsterId) ||
      !isName(monster.name) ||
      (monster.introduction !== undefined && !isName(monster.introduction)) ||
      typeof monster.statsRef !== 'number' ||
      !Number.isSafeInteger(monster.statsRef) ||
      !stats[monster.statsRef] ||
      ['stats', 'modifiers', 'monsterTemplateId', 'camp'].some((key) => key in monster) ||
      !Array.isArray(monster.weaknesses) ||
      !Array.isArray(monster.resistances) ||
      !Array.isArray(monster.specialResistances) ||
      !Array.isArray(monster.summons) ||
      !Array.isArray(monster.skills) ||
      !Array.isArray(monster.skillPhases) ||
      !monster.skillPhases.length
    )
      throw new Error(`Enemy ${id} has an invalid Monster or stat reference`);
    if (
      monster.weaknesses.some(
        (entry) =>
          !isRecord(entry) ||
          typeof entry.element !== 'string' ||
          !isElementType(entry.element) ||
          !isName(entry.name)
      ) ||
      monster.resistances.some(
        (entry) =>
          !isRecord(entry) ||
          typeof entry.element !== 'string' ||
          !isElementType(entry.element) ||
          !isName(entry.name) ||
          typeof entry.value !== 'number' ||
          !Number.isFinite(entry.value) ||
          entry.value === 0
      ) ||
      monster.specialResistances.some(
        (entry) =>
          !isRecord(entry) || !isName(entry.code) || !isName(entry.label) || !isDecimal(entry.value)
      )
    ) {
      throw new Error(`Monster ${monster.monsterId} has invalid weaknesses or resistances`);
    }
    monsterIds.add(monster.monsterId);
    referencedStats.add(monster.statsRef);
    const bindings = new Set<string>();
    for (const binding of monster.skills) {
      if (
        !isRecord(binding) ||
        !isId(binding.id) ||
        !definitions.has(binding.id) ||
        bindings.has(binding.id) ||
        !optionalFields(binding, ['id'], ['detail']) ||
        containsRawSkillField(binding)
      )
        throw new Error(`Monster ${monster.monsterId} has an invalid skill binding`);
      const { detail } = binding;
      if (
        detail !== undefined &&
        (!isRecord(detail) ||
          !optionalFields(detail, [], numericDetailFields) ||
          Object.entries(numericDetailValidators).some(
            ([field, validate]) => Object.hasOwn(detail, field) && !validate(detail[field])
          ))
      )
        throw new Error(
          `Monster ${monster.monsterId} skill ${binding.id} has invalid numeric details`
        );
      bindings.add(binding.id);
      referencedSkills.add(binding.id);
    }
    let lastPhase = 0;
    const phaseSkills = new Set();
    for (const phase of monster.skillPhases) {
      if (
        !isRecord(phase) ||
        typeof phase.index !== 'number' ||
        !Number.isSafeInteger(phase.index) ||
        phase.index <= lastPhase ||
        !Array.isArray(phase.skillIds) ||
        !unique(phase.skillIds) ||
        !phase.skillIds.every((skillId) => bindings.has(skillId))
      )
        throw new Error(`Monster ${monster.monsterId} has an invalid phase reference`);
      lastPhase = phase.index;
      for (const skillId of phase.skillIds) phaseSkills.add(skillId);
    }
    if (phaseSkills.size !== bindings.size)
      throw new Error(`Monster ${monster.monsterId} has an unassigned skill`);
  }
  if (
    !isId(value.defaultMonsterId) ||
    !monsterIds.has(value.defaultMonsterId) ||
    !unique(definitionIds) ||
    referencedSkills.size !== definitions.size ||
    referencedStats.size !== stats.length ||
    !unique(stats.map((stat) => JSON.stringify(stat)))
  )
    throw new Error(`Enemy ${id} has an invalid default or shared inventory`);
}

export function assertEnemyConsumerClosure(details: Enemy[], catalog: EnemyCatalogEntry[]): void {
  const templates = new Map(details.map((enemy) => [enemy.template.monsterTemplateId, enemy]));
  const monsters = new Map<string, { owner: Enemy; variant: MonsterVariant }>();
  for (const owner of details) {
    for (const variant of owner.monsters) {
      if (monsters.has(variant.monsterId))
        throw new Error(`Duplicate Monster ${variant.monsterId}`);
      monsters.set(variant.monsterId, { owner, variant });
    }
  }
  if (
    !unique(details.map(({ template }) => template.monsterTemplateId)) ||
    !unique(catalog.map(({ id }) => id)) ||
    catalog.length !== templates.size
  ) {
    throw new Error('Enemy catalog and detail inventories differ');
  }
  for (const entry of catalog) {
    const detail = templates.get(entry.id);
    const representative = monsters.get(detail?.defaultMonsterId ?? '')?.variant;
    if (
      !detail ||
      !representative ||
      entry.name !== detail.template.name ||
      entry.type !== detail.template.rank ||
      entry.camp?.id !== detail.template.camp.id ||
      entry.camp.sortId !== detail.template.camp.sortId ||
      entry.camp.name !== detail.template.camp.name ||
      'description' in entry ||
      entry.representative?.monsterId !== representative.monsterId ||
      JSON.stringify(entry.representative.weaknesses) !==
        JSON.stringify(representative.weaknesses) ||
      JSON.stringify(entry.variants) !==
        JSON.stringify(detail.monsters.map(({ monsterId, name }) => ({ monsterId, name })))
    ) {
      throw new Error(`Enemy catalog ${entry.id} does not match its Template and Monsters`);
    }
  }
  for (const { variant } of monsters.values()) {
    const seen = new Set<string>();
    for (const summon of variant.summons) {
      const target = monsters.get(summon.monsterId);
      if (
        !target ||
        seen.has(summon.monsterId) ||
        summon.monsterTemplateId !== target.owner.template.monsterTemplateId ||
        summon.href !== enemyDetailHref(summon.monsterTemplateId, summon.monsterId) ||
        summon.name !== target.variant.name ||
        summon.rank !== target.owner.template.rank ||
        JSON.stringify(summon.weaknesses) !== JSON.stringify(target.variant.weaknesses)
      ) {
        throw new Error(
          `Monster ${variant.monsterId} has an invalid summon reference ${summon.monsterId}`
        );
      }
      seen.add(summon.monsterId);
    }
  }
}
