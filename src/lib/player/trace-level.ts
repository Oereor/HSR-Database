import type { PlayerRuntimeData } from './runtime-data.js';

type RankIncreases = PlayerRuntimeData['eidolonSkillLevels'][string];
export type PlayerTraceBonuses = Record<string, Record<string, number[]>>;

function rankIncrease(skillIds: readonly string[], entries: RankIncreases[string]): number {
  let best: number | undefined;
  for (const { skillId, levelDelta } of entries)
    if (skillIds.includes(skillId))
      best = best === undefined ? levelDelta : Math.max(best, levelDelta);
  return best ?? 0;
}

export function traceLevelBonus(
  skillIds: readonly string[] | undefined,
  increases: RankIncreases | undefined,
  eidolon: number
): number {
  if (!skillIds?.length || !increases || eidolon < 1) return 0;
  let bonus = 0;
  for (const [key, entries] of Object.entries(increases)) {
    const rank = Number(key);
    if (Number.isSafeInteger(rank) && rank > 0 && String(rank) === key && rank <= eidolon)
      bonus += rankIncrease(skillIds, entries);
  }
  return bonus;
}

/** Emit cumulative bonuses only for trace points affected by the avatar's ranks. */
export function compilePlayerTraceBonuses(runtime: PlayerRuntimeData): PlayerTraceBonuses {
  const result: PlayerTraceBonuses = {};
  const traces = Object.entries(runtime.traces).filter(([, trace]) => trace.skillIds.length);
  for (const [avatarId, increases] of Object.entries(runtime.eidolonSkillLevels)) {
    const maxRank = Math.max(0, ...Object.keys(increases).map(Number));
    for (const [pointId, { skillIds }] of traces) {
      const cumulative = [0];
      let bonus = 0;
      for (let rank = 1; rank <= maxRank; rank++) {
        bonus += rankIncrease(skillIds, increases[rank] ?? []);
        cumulative.push(bonus);
      }
      if (cumulative.some((value) => value !== 0)) (result[avatarId] ??= {})[pointId] = cumulative;
    }
  }
  return result;
}
