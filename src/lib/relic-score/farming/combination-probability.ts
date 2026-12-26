import type { RelicSlot } from '../../domain/types.js';
import type { RelicStatKey } from '../stat-registry.js';
import type { CompiledProbabilityModel } from './probability-model.js';

export const SUBSTAT_COUNT = 4;

export function mainExclusion(
  model: CompiledProbabilityModel,
  slot: RelicSlot,
  main: RelicStatKey
): number {
  if (!model.mainBySlot[slot]?.some(({ key }) => key === main))
    throw new Error(`Illegal main stat ${slot}:${main}`);
  return model.substats.findIndex(({ key }) => key === main);
}

export function enhancementBranches(model: CompiledProbabilityModel) {
  const { nodes } = model.config.enhancementModel;
  const { threeProbability, fourProbability } = model.config.initialSubstatModel;
  return [
    { upgrades: nodes.length - 1, probability: threeProbability },
    { upgrades: nodes.length, probability: fourProbability }
  ];
}

/** Sum all ordered paths to each unordered subset, without subtracting selected weights. */
export function substatCombinations(model: CompiledProbabilityModel, excluded: number) {
  let layer = new Map([[0, 1]]);
  const weights = model.substats.map(({ weight }, index) => (index === excluded ? 0 : weight));
  for (let size = 0; size < SUBSTAT_COUNT; size++) {
    const next = new Map<number, number>();
    for (const [mask, mass] of layer) {
      const remaining = weights.map((weight, index) => (mask & (1 << index) ? 0 : weight));
      const total = remaining.reduce((sum, weight) => sum + weight, 0);
      for (const [index, weight] of remaining.entries()) {
        if (!weight) continue;
        const selected = mask | (1 << index);
        next.set(selected, (next.get(selected) ?? 0) + mass * (weight / total));
      }
    }
    layer = next;
  }
  return Array.from(layer, ([mask, probability]) => ({
    indices: weights.flatMap((_, index) => (mask & (1 << index) ? [index] : [])),
    probability
  }));
}
