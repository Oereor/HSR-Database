export type EnemyTaskRaw = Record<string, any>;

export const DAMAGE_TASK = 'RPG.GameCore.DamageByAttackProperty';

export interface EnemyTaskNode {
  row?: EnemyTaskRaw;
  children: Array<[key: string, node: EnemyTaskNode]>;
  hasRetarget: boolean;
  hasDamageBoundary: boolean;
}

export function asTaskRecord(value: unknown): EnemyTaskRaw | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as EnemyTaskRaw)
    : undefined;
}

export function targetAlias(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  const alias = asTaskRecord(value)?.Alias;
  return typeof alias === 'string' ? alias : undefined;
}

function taskNode(value: unknown): EnemyTaskNode | undefined {
  const row = asTaskRecord(value);
  if (!row && !Array.isArray(value)) return undefined;
  const children: EnemyTaskNode['children'] = [];
  for (const [key, child] of Object.entries(row ?? (value as unknown[]))) {
    if (key === 'Predicate' || key === '$type') continue;
    const node = taskNode(child);
    if (node) children.push([key, node]);
  }
  if (!children.length && typeof row?.$type !== 'string') return undefined;
  return {
    row,
    children,
    hasRetarget:
      row?.$type === 'RPG.GameCore.Retarget' || children.some(([, child]) => child.hasRetarget),
    hasDamageBoundary:
      row?.$type === DAMAGE_TASK ||
      /(?:Retarget|Loop|Bounce|SkillPerformFinish|StopTimeline|ForceKill)/.test(row?.$type ?? '') ||
      children.some(([, child]) => child.hasDamageBoundary)
  };
}

// Ability definitions are shared across Monster variants. Only the syntax is cached.
const abilityTrees = new WeakMap<EnemyTaskRaw, EnemyTaskNode>();

export function abilityTaskTree(ability: EnemyTaskRaw): EnemyTaskNode {
  let tree = abilityTrees.get(ability);
  if (!tree) {
    tree = taskNode(ability) ?? {
      row: ability,
      children: [],
      hasRetarget: false,
      hasDamageBoundary: false
    };
    abilityTrees.set(ability, tree);
  }
  return tree;
}

export function childTask(node: EnemyTaskNode, key: string): EnemyTaskNode | undefined {
  return node.children.find(([name]) => name === key)?.[1];
}

export function visitTasks(
  node: EnemyTaskNode,
  visit: (row: EnemyTaskRaw, conditional: boolean) => void,
  conditional = false,
  skipModifierDefinitions = false
): void {
  if (typeof node.row?.$type === 'string') visit(node.row, conditional);
  for (const [key, child] of node.children) {
    if (skipModifierDefinitions && ['Modifiers', 'GlobalModifiers', '_CallbackList'].includes(key))
      continue;
    visitTasks(
      child,
      visit,
      conditional || key === 'SuccessTaskList' || key === 'FailedTaskList' || key === 'TaskList',
      skipModifierDefinitions
    );
  }
}
