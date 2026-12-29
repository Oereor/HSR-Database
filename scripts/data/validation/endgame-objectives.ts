import { challengeObjectiveTables, type EndgameMode } from '../../../src/lib/domain/endgame.js';
import { gameTextToPlain } from '../../../src/lib/domain/game-text.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function assertEndgameObjectives(value: unknown, mode: EndgameMode, location: string) {
  if (value === undefined) return;
  const invalid = () => {
    throw new Error(`Invalid Endgame challenge objectives at ${location}`);
  };
  const table = mode === 'aa' ? 'BattleTargetConfig' : challengeObjectiveTables[mode];
  const conditions =
    mode === 'aa'
      ? ['rounds-used', 'downed-characters']
      : mode === 'moc'
        ? ['rounds-left', 'downed-characters']
        : ['score'];

  function target(row: unknown, expectedTable = table, expectedConditions = conditions) {
    if (
      !isRecord(row) ||
      row.table !== expectedTable ||
      !Number.isSafeInteger(row.id) ||
      Number(row.id) <= 0 ||
      !Number.isSafeInteger(row.threshold) ||
      Number(row.threshold) < 0 ||
      typeof row.condition !== 'string' ||
      !expectedConditions.includes(row.condition) ||
      'textSource' in row ||
      (row.text !== undefined &&
        (typeof row.text !== 'string' ||
          !gameTextToPlain(row.text).trim() ||
          /#\d+/.test(row.text)))
    )
      invalid();
  }
  if (!isRecord(value) || !Array.isArray(value.main)) return invalid();
  value.main.forEach((row) => target(row));
  const starward = value.starward;
  if (starward === undefined) {
    if (!value.main.length) invalid();
    return;
  }
  if (mode === 'aa' || !isRecord(starward) || !Array.isArray(starward.stars)) return invalid();
  if (!starward.stars.length && starward.prismatic === undefined && starward.clear === undefined)
    invalid();
  starward.stars.forEach((row) => target(row));
  if (starward.prismatic !== undefined) target(starward.prismatic);
  if (starward.clear !== undefined) {
    if (mode !== 'pf') invalid();
    target(starward.clear, 'BattleTargetConfig', ['score']);
  }
}
