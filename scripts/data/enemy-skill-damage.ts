import type {
  EnemySkillDamage,
  EnemySkillDamageScaling,
  EnemySkillDamageTarget
} from '../../src/lib/domain/types.js';
import type { DecimalString } from '../../src/lib/domain/endgame.js';
import {
  addDecimals,
  canonicalDecimal,
  compareDecimals,
  decimalEquals,
  multiplyDecimals,
  parseDecimal
} from './decimal.js';
import { decodePostfix, dynamicKeyHash } from './static-postfix.js';
import {
  childTask,
  DAMAGE_TASK,
  targetAlias,
  type EnemyTaskNode,
  type EnemyTaskRaw as Raw
} from './enemy-skill-tasks.js';

type Role = EnemySkillDamageTarget | 'sweep-left' | 'sweep-right';
type Marker = 'marked' | 'other-marked';
type DamageRow = Omit<EnemySkillDamage, 'multipliers'>;
type Resolve = (value: unknown, task?: Raw, symbol?: number) => DecimalString | undefined;
type Publish = (row: DamageRow, value: DecimalString) => void;

export type EnemySkillDamageDiagnostic =
  | 'damage-unresolved-value'
  | 'damage-unsupported-expression'
  | 'damage-negative-value'
  | 'damage-unsupported-formula'
  | 'damage-unresolved-split'
  | 'damage-target-unmapped'
  | 'damage-target-degraded';

interface Hit {
  role?: Role;
  scaling?: EnemySkillDamageScaling;
  settlement?: string;
  value?: DecimalString;
  product: boolean;
}

const ZERO = parseDecimal('0');
const ONE = parseDecimal('1');
const EXTRA_DAMAGE_FIELDS = ['DamageValue', 'ExtraDamagePercentage', 'BreakDamagePercentage'];
const DIRECT_ATTACK_TYPES = new Set([
  undefined,
  'Normal',
  'Pursued',
  'Insert',
  'Ultra',
  'TrueDamage'
]);

const LINEAR_LISTS = new Set([
  'OnStart',
  'OnHit',
  'OnProjectileHit',
  'SuccessTaskList',
  'FailedTaskList',
  'TaskList'
]);

function damageTarget(value: unknown): Role | undefined {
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
    case 'AbilityTargetLeftEntity':
      return 'sweep-left';
    case 'AbilityTargetRightEntity':
      return 'sweep-right';
    default:
      return undefined;
  }
}

/** Preserve the reviewed marker meaning; it grants no numeric or scheduling exception. */
function reviewedMarker(skillId: string, row: Raw): Marker | undefined {
  if (skillId !== '406401207' || row.$type !== 'RPG.GameCore.Retarget') return undefined;
  switch (row.Predicate?.ModifierName?.Value) {
    case 'MMonster_W4_Serpent_01_Charge02_Target':
      return 'marked';
    case 'MMonster_W4_Serpent_01_Charge02_Target_Sub':
      return 'other-marked';
    default:
      return undefined;
  }
}

export function normalizeEnemySkillMultipliers(values: readonly DecimalString[]): DecimalString[] {
  return [...values]
    .sort(compareDecimals)
    .filter((value, index, ordered) => index === 0 || !decimalEquals(value, ordered[index - 1]));
}

function damageScaling(row: Raw, resolve: Resolve): EnemySkillDamageScaling | undefined {
  const attack = row.AttackProperty;
  if (!attack || !DIRECT_ATTACK_TYPES.has(attack.AttackType)) return undefined;
  if (attack.FinalFormulaType !== undefined && attack.FinalFormulaType !== 'ByBaseDamage')
    return undefined;
  if (
    [row.OverrideAttacker, attack.OverrideAttacker].some(
      (source) => source !== undefined && targetAlias(source) !== 'Caster'
    ) ||
    EXTRA_DAMAGE_FIELDS.some((key) => {
      if (!Object.hasOwn(attack, key)) return false;
      const value = resolve(attack[key]);
      return value === undefined || !decimalEquals(value, ZERO);
    })
  )
    return undefined;
  switch (attack.FormulaType) {
    case 'ByMaxHP':
      return 'caster-max-hp';
    case 'ByDefenderMaxHP':
      return 'target-max-hp';
    case 'ByAttack':
      return 'attack';
    case undefined:
      return attack.AttackType === 'TrueDamage' ? undefined : 'attack';
    default:
      return undefined;
  }
}

/** Read a coefficient from an adjacent MaxHP read followed by a pure product. */
function targetHpProduct(previous: Raw | undefined, row: Raw, resolve: Resolve) {
  const attack = row.AttackProperty;
  if (
    previous?.$type !== 'RPG.GameCore.SetDynamicValueByProperty' ||
    previous.Value !== 'MaxHP' ||
    typeof previous.DynamicKey !== 'string' ||
    targetAlias(previous.ReadTargetType) !== 'ParamEntity' ||
    targetAlias(row.TargetType) !== 'ParamEntity' ||
    row.OverrideAttacker !== undefined ||
    !attack ||
    [
      'FormulaType',
      'DamagePercentage',
      'HitSplitRatio',
      'ExtraDamagePercentage',
      'BreakDamagePercentage',
      'OverrideAttacker'
    ].some((key) => Object.hasOwn(attack, key)) ||
    attack.AttackType !== 'Normal' ||
    attack.FinalFormulaType !== 'ByBaseDamage' ||
    attack.DamageValue?.IsDynamic !== true
  )
    return undefined;
  const expression = decodePostfix(attack.DamageValue.PostfixExpr);
  const symbol = dynamicKeyHash(previous.DynamicKey);
  if (
    'reason' in expression ||
    expression.instructions.filter((item) => item.kind === 'read' && item.hash === symbol)
      .length !== 1 ||
    !expression.instructions.every(({ kind }) => ['read', 'fixed', 'multiply'].includes(kind))
  )
    return undefined;
  const value = resolve(attack.DamageValue, row, symbol);
  return value !== undefined && compareDecimals(value, ZERO) >= 0
    ? canonicalDecimal(value)
    : undefined;
}

function extractHit(
  row: Raw,
  resolve: (value: unknown) => DecimalString | undefined,
  degraded: boolean,
  marker: Marker | undefined,
  casterBound: boolean,
  diagnostic: (reason: EnemySkillDamageDiagnostic) => void
): Hit {
  const attack = row.AttackProperty;
  const percentage = attack?.DamagePercentage;
  const basis = damageScaling(row, resolve);
  const scaling = basis === 'caster-max-hp' && !casterBound ? undefined : basis;
  if (!scaling) diagnostic('damage-unsupported-formula');
  const resolved = scaling ? resolve(percentage) : undefined;
  let value = resolved;
  if (scaling && resolved === undefined) {
    const decoded = decodePostfix(percentage?.PostfixExpr);
    diagnostic(
      percentage?.IsDynamic === true && 'reason' in decoded
        ? 'damage-unsupported-expression'
        : 'damage-unresolved-value'
    );
  } else if (resolved !== undefined && compareDecimals(resolved, ZERO) < 0) {
    diagnostic('damage-negative-value');
    value = undefined;
  }
  const hasSplit = !!attack && Object.hasOwn(attack, 'HitSplitRatio');
  if (scaling && hasSplit) {
    const split = resolve(attack.HitSplitRatio);
    if (split === undefined || compareDecimals(split, ZERO) < 0) {
      diagnostic('damage-unresolved-split');
      value = undefined;
    } else if (value !== undefined && !decimalEquals(split, ONE)) {
      value = canonicalDecimal(multiplyDecimals([value, split]));
    }
  }
  let role = marker ?? damageTarget(row.TargetType);
  // Explicit whole-side sets and reviewed marks retain their meaning after retargeting.
  if (degraded && !marker && role && !['all', 'enemy-side', 'self'].includes(role)) {
    role = undefined;
    if (value) diagnostic('damage-target-degraded');
  } else if (!role && value) diagnostic('damage-target-unmapped');
  const decoded =
    percentage?.IsDynamic === true ? decodePostfix(percentage.PostfixExpr) : undefined;
  return {
    role,
    scaling,
    value,
    product:
      hasSplit ||
      (!!decoded &&
        'instructions' in decoded &&
        decoded.instructions.some(({ kind }) => kind === 'multiply')),
    settlement: attack
      ? JSON.stringify([
          attack.AttackType === 'Normal' ? undefined : attack.AttackType,
          attack.FinalFormulaType,
          attack.DamageType,
          attack.DamageBehavior,
          attack.IsNonlethal
        ])
      : undefined
  };
}

/** Per-impact reading for a caller that has verified the selected target and loop. */
export function selectedDamageMultiplier(row: Raw, resolve: Resolve) {
  const hit = extractHit(row, resolve, true, undefined, true, () => {});
  return hit.scaling && hit.value !== undefined
    ? { scaling: hit.scaling, ratio: canonicalDecimal(hit.value) }
    : undefined;
}

/** Aggregate only direct, resolved hits with a trusted role in one local linear segment. */
function localCandidates(hits: readonly Hit[], publish: Publish): void {
  const groups = new Map<string, Hit[]>();
  const unresolvedRoles = new Set(hits.filter(({ scaling }) => !scaling).map(({ role }) => role));
  for (const hit of hits) {
    if (!hit.scaling) continue;
    const key = JSON.stringify([hit.role, hit.scaling, hit.settlement]);
    groups.set(key, [...(groups.get(key) ?? []), hit]);
  }
  const left = hits.filter(({ role }) => role === 'sweep-left');
  const right = hits.filter(({ role }) => role === 'sweep-right');
  const center = hits.filter(({ role }) => role === 'primary');
  if (
    left.length === 1 &&
    right.length === 1 &&
    center.length === 1 &&
    center[0].scaling &&
    [...left, ...right].every(
      (hit) => hit.scaling === center[0].scaling && hit.settlement === center[0].settlement
    ) &&
    left[0].value &&
    right[0].value &&
    center[0].value &&
    decimalEquals(left[0].value, center[0].value) &&
    decimalEquals(right[0].value, center[0].value)
  ) {
    publish({ target: 'each-swept', scaling: center[0].scaling }, center[0].value);
    for (const [key, [hit]] of groups)
      if (hit.role === 'sweep-left' || hit.role === 'sweep-right' || hit.role === 'primary')
        groups.delete(key);
  }
  for (const group of groups.values()) {
    const { role, scaling } = group[0];
    if (!scaling) continue;
    const knownRole = role === 'sweep-left' || role === 'sweep-right' ? undefined : role;
    const row: DamageRow = { ...(knownRole ? { target: knownRole } : {}), scaling };
    if (knownRole && !unresolvedRoles.has(role) && group.every((hit) => hit.value !== undefined)) {
      const sum = addDecimals(group.map((hit) => hit.value!));
      publish(row, group.some((hit) => hit.product) ? canonicalDecimal(sum) : sum);
    } else {
      // Unknown targets may denote different entities; unresolved siblings forbid a partial sum.
      for (const hit of group)
        if (hit.value !== undefined)
          publish(
            knownRole ? { ...row, granularity: 'per-hit' } : row,
            hit.product ? canonicalDecimal(hit.value) : hit.value
          );
    }
  }
}

/** Each ability/list boundary produces candidates independently, without runtime path expansion. */
export function collectEnemySkillDamage(
  abilities: readonly EnemyTaskNode[],
  skillId: string,
  resolve: Resolve,
  onDiagnostic?: (reason: EnemySkillDamageDiagnostic) => void,
  excluded: ReadonlySet<Raw> = new Set()
): EnemySkillDamage[] {
  const candidates = new Map<string, { row: DamageRow; values: DecimalString[] }>();
  const reasons = new Set<EnemySkillDamageDiagnostic>();
  const diagnostic = (reason: EnemySkillDamageDiagnostic) => reasons.add(reason);
  const publish: Publish = (row, value) => {
    const key = JSON.stringify([row.target, row.scaling, row.granularity]);
    const found = candidates.get(key);
    if (found) found.values.push(value);
    else candidates.set(key, { row, values: [value] });
  };
  const walk = (
    node: EnemyTaskNode,
    degraded: boolean,
    marker?: Marker,
    linear = false,
    retargetList = false,
    casterBound = true
  ): void => {
    const { row, children } = node;
    if (!row) {
      if (!linear) {
        for (const [, child] of children) walk(child, degraded, marker, false, false, casterBound);
        return;
      }
      let hits: Hit[] = [];
      let targetDegraded = degraded;
      const flush = () => {
        localCandidates(hits, publish);
        hits = [];
      };
      for (const [index, [, child]] of children.entries()) {
        const row = child.row;
        if (row?.$type === DAMAGE_TASK) {
          if (excluded.has(row)) {
            flush();
            continue;
          }
          const hpRatio = retargetList
            ? targetHpProduct(children[index - 1]?.[1].row, row, resolve)
            : undefined;
          if (hpRatio !== undefined) {
            flush();
            publish(
              { target: 'selected', scaling: 'target-max-hp', granularity: 'per-hit' },
              hpRatio
            );
            continue;
          }
          const hit = extractHit(
            row,
            (value) => resolve(value, row),
            targetDegraded,
            marker,
            casterBound,
            diagnostic
          );
          // An unmapped target must not bridge two trusted hits into one sum.
          if (!hit.role) {
            flush();
            localCandidates([hit], publish);
          } else hits.push(hit);
          continue;
        }
        if (child.hasDamageBoundary) flush();
        walk(child, targetDegraded, marker, false, false, casterBound);
        if (child.hasRetarget) targetDegraded = true;
      }
      flush();
      return;
    }
    if (row.$type === DAMAGE_TASK) {
      if (excluded.has(row)) return;
      localCandidates(
        [
          extractHit(row, (value) => resolve(value, row), degraded, marker, casterBound, diagnostic)
        ],
        publish
      );
      return;
    }
    const nextMarker = reviewedMarker(skillId, row) ?? marker;
    const nextDegraded = degraded || row.$type === 'RPG.GameCore.Retarget';
    for (const [key, child] of children) {
      if (['Modifiers', 'GlobalModifiers', '_CallbackList'].includes(key)) continue;
      const callbackDegraded =
        !!row.Name && key !== 'OnStart' && !!childTask(node, 'OnStart')?.hasRetarget;
      walk(
        child,
        nextDegraded || callbackDegraded,
        nextMarker,
        LINEAR_LISTS.has(key),
        key === 'TaskList' && row.$type === 'RPG.GameCore.Retarget' && !!row.TargetType,
        casterBound
      );
    }
  };
  for (const ability of abilities) walk(ability, false);
  for (const reason of reasons) onDiagnostic?.(reason);
  return [...candidates.values()].map(({ row, values }) => ({
    ...row,
    multipliers: normalizeEnemySkillMultipliers(values)
  }));
}
