import type { EnemySkillBounceCandidate, EnemySkillBounceHit } from '../../src/lib/domain/types.js';
import { canonicalDecimal, decimalEquals } from './decimal.js';
import { selectedDamageMultiplier } from './enemy-skill-damage.js';
import type { SelectedHitLoop } from './enemy-skill-energy.js';
import {
  compatibleEnemyBranches,
  type EnemyStaticState,
  type EnemyStaticValues
} from './enemy-skill-static.js';
import {
  childTask,
  DAMAGE_TASK,
  targetAlias,
  type EnemyTaskNode,
  type EnemyTaskRaw
} from './enemy-skill-tasks.js';

type Raw = EnemyTaskRaw;
const PREFIX = 'RPG.GameCore.';

/** Each successful selection runs one eligible hit. Predicates may choose its form. */
function oneHitPerSelection(witness: SelectedHitLoop) {
  const expected = new Set(witness.damageTasks);
  const seen = new Set<Raw>();
  const count = (list: EnemyTaskNode | undefined, depth: number): number | undefined => {
    if (depth > 16) return undefined;
    let total = 0;
    for (const [, node] of list?.children ?? []) {
      const raw = node.row;
      if (!raw) return undefined;
      if (raw.$type === DAMAGE_TASK) {
        if (!expected.has(raw) || targetAlias(raw.TargetType) !== 'ParamEntity') return undefined;
        seen.add(raw);
        total++;
      } else if (raw.$type === PREFIX + 'PredicateTaskList') {
        const a = count(childTask(node, 'SuccessTaskList'), depth + 1);
        const b = count(childTask(node, 'FailedTaskList'), depth + 1);
        if (a === undefined || a !== b) return undefined;
        total += a;
      } else if (
        node.hasDamageBoundary ||
        /(?:TriggerAbility|TaskListTemplate|TurnInsert|Projectile|AttackData)/.test(raw.$type ?? '')
      ) {
        return undefined;
      }
      if (total > 1) return undefined;
    }
    return total;
  };
  const checkRetarget = (node: EnemyTaskNode, depth = 0): boolean => {
    if (
      depth >= 4 ||
      node.row?.$type !== PREFIX + 'Retarget' ||
      node.row.ByRandom !== true ||
      childTask(node, 'SuccessTaskList') ||
      count(childTask(node, 'TaskList'), 0) !== 1
    )
      return false;
    const fallback = childTask(node, 'FailedTaskList')?.children ?? [];
    return !fallback.length || (fallback.length === 1 && checkRetarget(fallback[0][1], depth + 1));
  };
  const selection = childTask(witness.loop, 'TaskList')?.children[0]?.[1];
  return !!selection && checkRetarget(selection) && expected.size === seen.size;
}

function branchLabel(
  branches: EnemyStaticState['branches']
): EnemySkillBounceCandidate['condition'] {
  if (!branches.size) return undefined;
  if (branches.size === 1) {
    const [[node, success]] = branches;
    const predicate = node.Predicate;
    // This FT protocol identifies the caster's special-action state, including inverted predicates.
    if (
      predicate?.$type === PREFIX + 'ByIsContainModifier' &&
      targetAlias(predicate.TargetType) === 'Caster' &&
      predicate.ModifierName?.Value === 'MMonster_W4_Nikadory_00_FT_SpecialAction'
    )
      return success !== (predicate.Inverse === true) ? 'special-action' : 'standard';
  }
  return 'conditional';
}

function sameHit(left: EnemySkillBounceHit, right: EnemySkillBounceHit): boolean {
  return left.scaling === right.scaling && decimalEquals(left.ratio, right.ratio);
}

export function collectEnemySkillBounce(
  loops: readonly SelectedHitLoop[],
  values: EnemyStaticValues
): { bounce: EnemySkillBounceCandidate[]; matched: ReadonlySet<Raw> } {
  const empty = { bounce: [], matched: new Set<Raw>() };
  if (loops.length !== 2 || loops[0].ability !== loops[1].ability) return empty;
  const [first, later] = loops;
  const list = childTask(first.ability, 'OnStart')?.children.map(([, node]) => node) ?? [];
  const start = list.indexOf(first.loop);
  const end = list.indexOf(later.loop);
  // Two sequential loops may be separated solely by writes to their local counters.
  if (
    start < 0 ||
    end <= start ||
    list.slice(start + 1, end).some((node) => node.row?.$type !== PREFIX + 'SetDynamicValue') ||
    !loops.every(oneHitPerSelection)
  )
    return empty;

  const countFor = (loop: SelectedHitLoop, state: EnemyStaticState): number | undefined => {
    const amount = values.inState(state, loop.loop.row?.MaxLoopCount);
    const count = amount === undefined ? '' : canonicalDecimal(amount);
    if (!/^[1-9]\d{0,3}$/.test(count) || Number(count) > 4096) return undefined;
    return Number(count);
  };
  const reading = (loop: SelectedHitLoop, entry: EnemyStaticState) => {
    let result: EnemySkillBounceHit | undefined;
    for (const row of loop.damageTasks) {
      for (const state of values.statesAt(row)) {
        if (!compatibleEnemyBranches(entry.branches, state.branches)) continue;
        const hit = selectedDamageMultiplier(row, (input) => values.inState(state, input));
        if (!hit || (result && !sameHit(result, hit))) return undefined;
        result = hit;
      }
    }
    return result;
  };

  const all: EnemySkillBounceCandidate[] = [];
  for (const initialState of values.statesAt(first.loop.row)) {
    if (countFor(first, initialState) !== 1) return empty;
    const initial = reading(first, initialState);
    const candidates = values
      .statesAt(later.loop.row)
      .filter((state) => compatibleEnemyBranches(initialState.branches, state.branches));
    if (!candidates.length) return empty;
    for (const state of candidates) {
      const count = countFor(later, state);
      if (count === undefined) return empty;
      const subsequent = reading(later, state);
      const condition = branchLabel(new Map([...initialState.branches, ...state.branches]));
      all.push({
        attackCount: 1 + count,
        ...(condition ? { condition } : {}),
        ...(initial && subsequent
          ? {
              damage: { initial, ...(!sameHit(initial, subsequent) ? { subsequent } : {}) }
            }
          : {})
      });
    }
  }
  if (!all.length) return empty;
  const outcomes = new Map(all.map((entry) => [JSON.stringify(entry), entry]));
  const common = {
    attackCount: all[0].attackCount,
    ...(all[0].damage ? { damage: all[0].damage } : {})
  };
  const same = all.every(
    (entry) =>
      entry.attackCount === common.attackCount &&
      JSON.stringify(entry.damage) === JSON.stringify(common.damage)
  );
  return {
    bounce: same
      ? [common]
      : [...outcomes.values()].sort(
          (a, b) => (a.condition === 'standard' ? 0 : 1) - (b.condition === 'standard' ? 0 : 1)
        ),
    matched: new Set(loops.flatMap(({ damageTasks }) => damageTasks))
  };
}
