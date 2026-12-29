import {
  challengeObjectiveTables,
  knightClearTemplateId,
  knightClearThresholdSource,
  type EndgameChallengeObjectives,
  type EndgameObjective,
  type EndgameObjectiveTable
} from '../../src/lib/domain/endgame.js';
import { textSource } from './domain/shared.js';
import { parseDecimal } from './decimal.js';
import type { TierceRow } from './endgame-config.js';
import type { EndgameDiagnosticSample } from './endgame.js';

type Context = EndgameDiagnosticSample['context'];
type ChallengeMode = keyof typeof challengeObjectiveTables;
type Row = { ID: number } & Record<string, unknown>;
export type PeakCommonConstantRow = { ConstValueName?: unknown; Value?: { IntValue?: unknown } };

export function readKnightClearThreshold(rows: readonly PeakCommonConstantRow[]): number {
  const { table, key, field } = knightClearThresholdSource;
  const location = `${table}.${key}.${field}`;
  if (!Array.isArray(rows)) throw new Error(`[Endgame:knight-clear] Expected an array in ${table}`);
  const entries = rows.filter((row) => row?.ConstValueName === key);
  if (entries.length !== 1)
    throw new Error(
      `[Endgame:knight-clear] Expected one ${location} entry, found ${entries.length}`
    );
  const threshold: unknown = entries[0].Value?.IntValue;
  if (typeof threshold !== 'number' || !Number.isSafeInteger(threshold) || threshold <= 0)
    throw new Error(`[Endgame:knight-clear] ${location} must be a positive safe integer`);
  return threshold;
}

const challengeConditions = new Map<unknown, EndgameObjective['condition']>([
  ['ROUNDS_LEFT', 'rounds-left'],
  ['DEAD_AVATAR', 'downed-characters'],
  ['TOTAL_SCORE', 'score']
]);

export function createEndgameObjectiveResolver(
  tables: Record<EndgameObjectiveTable, Row[]>,
  report: (code: string, message: string, context: Context) => void
) {
  const indexes = Object.fromEntries(
    Object.entries(tables).map(([table, rows]) => {
      const index = new Map<number, Row>();
      for (const row of rows) {
        if (index.has(row.ID)) throw new Error(`Duplicate ${table} objective ID ${row.ID}`);
        index.set(row.ID, row);
      }
      return [table, index];
    })
  ) as Record<EndgameObjectiveTable, Map<number, Row>>;

  function makeObjective(
    table: EndgameObjectiveTable,
    row: Row,
    condition: EndgameObjective['condition'],
    context: Context
  ): EndgameObjective | undefined {
    const battle = table === 'BattleTargetConfig';
    const field = battle ? 'TargetParam' : 'ChallengeTargetParam1';
    const rawThreshold = row[field];
    const threshold =
      rawThreshold === undefined && condition === 'downed-characters' ? 0 : rawThreshold;
    if (typeof threshold !== 'number' || !Number.isSafeInteger(threshold) || threshold < 0) {
      report('invalid-objective-parameter', 'Invalid or missing challenge objective parameter', {
        ...context,
        table,
        targetId: row.ID,
        targetField: field
      });
      return;
    }
    const textField = battle ? 'TargetName' : 'ChallengeTargetName';
    const source = textSource(row[textField]);
    if (!source) {
      report('invalid-objective-text-reference', 'Invalid or missing challenge objective TextRef', {
        ...context,
        table,
        targetId: row.ID,
        targetField: textField
      });
    }
    // AA's defeat-count text has no parameter. The threshold still belongs to its semantics.
    const params =
      battle && condition === 'downed-characters' ? [] : [parseDecimal(String(threshold))];
    return {
      id: row.ID,
      table,
      condition,
      threshold,
      ...(source ? { textSource: { kind: 'parameterized', ref: source.ref, params } } : {})
    };
  }

  function lookup(table: EndgameObjectiveTable, id: unknown, context: Context): Row | undefined {
    const row = typeof id === 'number' ? indexes[table].get(id) : undefined;
    if (!row)
      report('unresolved-objective-reference', 'Challenge objective ID could not be resolved', {
        ...context,
        table,
        targetId: typeof id === 'number' ? id : String(id)
      });
    return row;
  }

  function references(value: unknown, context: Context): unknown[] {
    if (value === undefined) return [];
    if (Array.isArray(value)) return value;
    report('invalid-objective-list', 'Challenge objective references must be an array', context);
    return [];
  }

  function challengeTarget(table: EndgameObjectiveTable, id: unknown, context: Context) {
    const row = lookup(table, id, context);
    if (!row) return [];
    const condition = challengeConditions.get(row.ChallengeTargetType);
    if (!condition) {
      report('unsupported-objective-condition', 'Unsupported challenge objective type', {
        ...context,
        table,
        targetId: row.ID,
        condition: String(row.ChallengeTargetType)
      });
      return [];
    }
    const objective = makeObjective(table, row, condition, context);
    return objective ? [objective] : [];
  }

  function pfClear(
    tierce: TierceRow,
    stars: EndgameObjective[],
    prismatic: EndgameObjective | undefined,
    context: Context
  ) {
    const table = 'BattleTargetConfig';
    const source = { ...context, table, field: 'LDKPJPCMMAE' };
    const rows = references(tierce.LDKPJPCMMAE, source)
      .map((id) => lookup(table, id, source))
      .filter((row) => row !== undefined);
    const pass = rows.filter(({ Type }) => Type === 'PassTarget');
    const challenge = rows.filter(({ Type }) => Type === 'ChallengeTarget');
    if (
      challenge.length !== 1 ||
      challenge[0].AbilityName !== 'BattleTarget_FantasticStoryBattleScore2' ||
      challenge[0].ParamType !== 'GreaterEqual' ||
      challenge[0].TargetParam !== prismatic?.threshold ||
      JSON.stringify(challenge[0].MultiTarget) !==
        JSON.stringify(stars.map(({ threshold }) => threshold))
    ) {
      report(
        'pf-starward-objective-mismatch',
        'PF Starward battle score tiers differ from the challenge targets',
        source
      );
    }
    if (
      pass.length !== 1 ||
      pass[0].AbilityName !== 'BattleTarget_FantasticStoryBattleScore1' ||
      pass[0].ParamType !== 'GreaterEqual' ||
      pass[0].TargetParam !== tierce.IDBJENCBJHM
    ) {
      report(
        'pf-starward-clear-mismatch',
        'PF Starward pass target does not match the configured clearance score',
        {
          ...source,
          score: String(tierce.IDBJENCBJHM)
        }
      );
      return;
    }
    return makeObjective(table, pass[0], 'score', source);
  }

  function challenge(
    mode: ChallengeMode,
    configId: number,
    ids: unknown,
    tierce: TierceRow | undefined,
    context: Context
  ): EndgameChallengeObjectives | undefined {
    const table = challengeObjectiveTables[mode];
    const mainSource = { ...context, field: 'ChallengeTargetID' };
    const main = references(ids, mainSource).flatMap((id, arrayIndex) =>
      challengeTarget(table, id, { ...mainSource, arrayIndex })
    );
    if (tierce?.DLCKKJFMJOB !== configId) return main.length ? { main } : undefined;

    const tierceSource = { ...context, tierceId: tierce.PHFMCACHFIJ };
    const starSource = { ...tierceSource, field: 'OGEOMCGNNMP' };
    const stars = references(tierce.OGEOMCGNNMP, starSource).flatMap((id, arrayIndex) =>
      challengeTarget(table, id, { ...starSource, arrayIndex })
    );
    const [prismatic] =
      tierce.GNGENMHNLAH === undefined
        ? []
        : challengeTarget(table, tierce.GNGENMHNLAH, { ...tierceSource, field: 'GNGENMHNLAH' });
    const clear = mode === 'pf' ? pfClear(tierce, stars, prismatic, tierceSource) : undefined;
    if (!stars.length && !prismatic && !clear) return main.length ? { main } : undefined;
    return {
      main,
      starward: { stars, ...(clear ? { clear } : {}), ...(prismatic ? { prismatic } : {}) }
    };
  }

  function arbitration(
    ids: unknown,
    field: 'NormalTargetList' | 'HardTarget',
    context: Context
  ): EndgameChallengeObjectives | undefined {
    const table = 'BattleTargetConfig';
    const source = { ...context, field };
    const targetIds =
      field === 'HardTarget' ? (ids === undefined ? [] : [ids]) : references(ids, source);
    const main = targetIds.flatMap((id, arrayIndex) => {
      const targetContext = { ...source, arrayIndex };
      const row = lookup(table, id, targetContext);
      if (!row) return [];
      const rounds =
        typeof row.AbilityName === 'string' &&
        /^BattleTarget_TurnLimit_PeakBattle_[1-9]\d*$/.test(row.AbilityName);
      const downed = field === 'NormalTargetList' && row.AbilityName === 'BattleTarget_DeathCount';
      if (
        row.Type !== 'ChallengeTarget' ||
        row.ParamType !== 'LessEqual' ||
        (!rounds && !downed) ||
        (field === 'HardTarget' && row.IconType !== 'PeakDifficultyBossStar')
      ) {
        report('invalid-aa-objective', 'Battle target is not a verified AA objective', {
          ...targetContext,
          table,
          targetId: row.ID
        });
        return [];
      }
      const objective = makeObjective(
        table,
        row,
        rounds ? 'rounds-used' : 'downed-characters',
        targetContext
      );
      return objective ? [objective] : [];
    });
    return main.length ? { main } : undefined;
  }

  function knightClear(constants: readonly PeakCommonConstantRow[]): EndgameObjective {
    const threshold = readKnightClearThreshold(constants);
    const table = 'BattleTargetConfig';
    const source = textSource(indexes[table].get(knightClearTemplateId)?.TargetName);
    if (!source)
      throw new Error(
        `[Endgame:knight-clear] Missing or invalid ${table}:${knightClearTemplateId}.TargetName`
      );
    return {
      id: knightClearTemplateId,
      table,
      condition: 'rounds-used',
      threshold,
      thresholdSource: knightClearThresholdSource,
      textSource: {
        kind: 'parameterized',
        ref: source.ref,
        params: [parseDecimal(String(threshold))]
      }
    };
  }

  return { challenge, arbitration, knightClear };
}
