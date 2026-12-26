export function substatRollEquivalent(actual: number, highRoll: number): number {
  if (!Number.isFinite(actual) || actual < 0 || !Number.isFinite(highRoll) || highRoll <= 0)
    throw new Error('Invalid Rating V2 utility input');
  return actual / highRoll;
}

export function weightedSubUtility(rollEquivalent: number, weight: number): number {
  if (!Number.isFinite(weight) || weight < 0 || weight > 1)
    throw new Error('Invalid Rating V2 utility input');
  return rollEquivalent * weight;
}
