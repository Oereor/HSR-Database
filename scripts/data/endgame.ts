import { access, readdir } from 'node:fs/promises';
import path from 'node:path';
import type {
  AnomalyArbitrationEncounter,
  AnomalyArbitrationGroup,
  AnomalyArbitrationJudgmentQuadrant,
  AnomalyArbitrationTrait,
  ApocalypticShadowAftertaste,
  ApocalypticShadowAxiomSet,
  ApocalypticShadowEncounter,
  ApocalypticShadowGroup,
  DecimalString,
  EliteContextSource,
  EliteGroupTable,
  EndgameBattleSlot,
  EndgameConfigProvenance,
  EndgameDatasetByMode,
  EndgameManifestSummary,
  EndgameMode,
  EndgameObjectiveTable,
  EndgameStage,
  EnemyMechanics,
  EnemyOccurrence,
  EnemyStatUnavailableReason,
  SummonedEnemyOccurrence,
  MocEncounter,
  MocGroup,
  MocMemoryTurbulence,
  PureFictionBaseMechanic,
  PureFictionBattleWillMechanic,
  PureFictionCacophony,
  PureFictionEncounter,
  PureFictionGroup,
  PureFictionMechanicEvidence,
  PureFictionWaveMechanic,
  ResolvedInternalStance,
  ResolvedEnemyStat,
  SpawnWave,
  SpawnWaveParam
} from '../../src/lib/domain/endgame.js';
import { ENDGAME_SCHEMA_VERSION, supportsEndgameSummons } from '../../src/lib/domain/endgame.js';
import { textSource as neutralTextSource } from './domain/shared.js';
import {
  compareDecimals,
  decimalEquals,
  decimalOf,
  internalStanceToToughness,
  isWholeDecimal,
  parseDecimal
} from './decimal.js';
import {
  resolveEndgameHpBase,
  resolveEnemyConfiguredStat,
  resolveEnemyInternalStance
} from './enemy-stats.js';
import {
  createSummonTaskResolver,
  directSummonIds,
  resolveSummonContext,
  selectSummonStats
} from './endgame-summons.js';
import { readRaw, readTable } from './raw.js';
import { createEnemyPhaseHpResolver } from './enemy-phase-hp.js';
import {
  challengeSlotSources,
  createEndgameConfigLoader,
  resolveEndgameSlots,
  type ChallengeSlotConfig,
  type EndgameSlotSource,
  type TierceRow
} from './endgame-config.js';
import { endgamePlacements } from './endgame-occurrences.js';
import {
  createEndgameObjectiveResolver,
  type PeakCommonConstantRow
} from './endgame-objectives.js';
import { ENDGAME_TABLE_NAMES } from './source-requirements.js';
import { resolvePureFictionFinalHp, resolvePureFictionHpModifier } from './pure-fiction-hp.js';
import {
  createMazeBuffResolver,
  type MazeBuffResolutionAudit,
  type MazeBuffRow
} from './maze-buffs.js';
import {
  createAsBossGuideResolver,
  type AsBossGuideAudit,
  type ChallengeBossMazeExtraRow,
  type ExtraEffectRow,
  type MonsterGuideConfigRow,
  type MonsterGuideTagRow
} from './as-boss-guides.js';

type Id = number;

interface HashRef {
  Hash: string;
}

interface ChallengeGroupRow {
  GroupID: Id;
  GroupName?: HashRef;
  ScheduleDataID?: Id;
  GlobalScheduleID?: Id;
  TierceID?: Id;
  MazeBuffID?: Id;
}

interface ChallengeConfigRow extends ChallengeSlotConfig {
  GroupID: Id;
  Name?: HashRef;
  Floor?: number;
  MazeBuffID?: Id;
  ChallengeTargetID?: unknown;
}

interface ChallengeStoryGroupExtraRow {
  GroupID: Id;
  SubMazeBuffList?: Id[];
  BuffList?: Id[];
}

interface ChallengeBossGroupExtraRow {
  GroupID: Id;
  BuffList1?: Id[];
  BuffList2?: Id[];
  BuffList3?: Id[];
}

export interface ScheduleRow {
  ID: Id;
  BeginTime: string;
  EndTime: string;
}

export interface GlobalScheduleRow {
  ID: Id;
  BeginTime?: string;
  GlobalBeginTime?: string;
  EndTime?: string;
  GlobalEndTime?: string;
}

export type EndgameScheduleSource =
  | {
      kind: 'challenge-maze' | 'challenge-story' | 'challenge-boss';
      schedules: ReadonlyMap<string, ScheduleRow>;
    }
  | { kind: 'global'; schedules: ReadonlyMap<string, GlobalScheduleRow> };

export interface ResolvedEndgameSchedule {
  begin: string;
  end: string;
  source: EndgameScheduleSource['kind'];
}

interface PlaneEventRow {
  EventID: Id;
  StageID?: Id;
}

interface StageDataEntry {
  BFLIFKBEOPJ?: string;
  MNDFOPKBHKP?: string;
}

interface StageRow {
  StageID: Id;
  HardLevelGroup: Id;
  Level: number;
  EliteGroup?: Id;
  StageAbilityConfig?: unknown[];
  StageConfigData?: StageDataEntry[];
  MonsterList?: Array<Record<string, Id>>;
}

export interface StageInvasionRow {
  StageID: Id;
  InvasionID: Id;
  MonsterInvasionList: Array<{ DBLDCKODNEN: Id }>;
}

export interface StageInvasionBuffRow {
  InvasionID: Id;
  MazeBuffID: Id;
}

export function createVoracityResolver(
  rows: readonly StageInvasionRow[],
  invasionBuffRows: readonly StageInvasionBuffRow[],
  mazeBuffRows: readonly MazeBuffRow[],
  issues: Pick<Diagnostics, 'warn'>
): (stageId: number, monsterId: number) => number | undefined {
  const rules = buildUniqueIndex(rows, (row) => row.StageID, 'StageInvasionConfig.StageID');
  const invasionBuffs = groupBy(invasionBuffRows, (row) => row.InvasionID);
  const mazeBuffs = groupBy(mazeBuffRows, (row) => row.ID);
  const levels = new Map<number, Map<number, number>>();
  for (const row of rules.values()) {
    const invasionMatches = invasionBuffs.get(String(row.InvasionID)) ?? [];
    if (invasionMatches.length !== 1) {
      issues.warn('unknown-voracity-invasion', 'InvasionID 必须对应唯一污染配置', {
        stageId: row.StageID,
        invasionId: row.InvasionID,
        matches: invasionMatches.length
      });
      continue;
    }
    const mazeBuffId = invasionMatches[0].MazeBuffID;
    const buffMatches = (mazeBuffs.get(String(mazeBuffId)) ?? []).filter(
      (buff) => (buff.Lv ?? 1) === 1
    );
    if (buffMatches.length !== 1) {
      issues.warn('unknown-voracity-maze-buff', '污染配置必须对应唯一 Lv=1 MazeBuff', {
        stageId: row.StageID,
        invasionId: row.InvasionID,
        mazeBuffId,
        matches: buffMatches.length
      });
      continue;
    }
    const bindingKey = buffMatches[0].InBattleBindingKey;
    const match = bindingKey?.match(/^ChallengePeakBattle_GluttonyAbility_LV([1-9]\d*)$/);
    const level = match ? Number(match[1]) : undefined;
    if (level === undefined || !Number.isSafeInteger(level)) {
      issues.warn('invalid-voracity-binding', '污染 MazeBuff 的绑定键没有有效等级', {
        stageId: row.StageID,
        invasionId: row.InvasionID,
        mazeBuffId,
        bindingKey
      });
      continue;
    }
    // LMEBOHHDIAG intentionally ignored for current Endgame presentation.
    levels.set(
      row.StageID,
      new Map(row.MonsterInvasionList.map((entry) => [entry.DBLDCKODNEN, level]))
    );
  }
  return (stageId, monsterId) => levels.get(stageId)?.get(monsterId);
}

interface MonsterRow {
  MonsterID: Id;
  MonsterTemplateID: Id;
  HPModifyRatio: unknown;
  SpeedModifyRatio?: unknown;
  SpeedModifyValue?: unknown;
  StanceModifyRatio?: unknown;
  StanceModifyValue?: unknown;
  EliteGroup?: Id;
  SummonIDList?: Id[];
}

interface MonsterTemplateRow {
  MonsterTemplateID: Id;
  MonsterName?: HashRef;
  HPBase: unknown;
  SpeedBase?: unknown;
  StanceBase?: unknown;
  StanceCount?: number;
  JsonConfig?: string;
  AIPath?: string;
  Rank?: string;
}

interface HardLevelRow {
  HardLevelGroup: Id;
  Level: number;
  HPRatio: unknown;
  SpeedRatio: unknown;
  StanceRatio: unknown;
}

interface EliteRow {
  EliteGroup: Id;
  HPRatio: unknown;
  SpeedRatio: unknown;
  StanceRatio: unknown;
}

interface InfiniteGroupRow {
  WaveGroupID: Id;
  WaveIDList?: Id[];
}

interface InfiniteWaveRow {
  InfiniteWaveID: Id;
  MonsterGroupIDList?: Id[];
  MaxMonsterCount?: number;
  MaxTeammateCount?: number;
  Ability?: string;
  ParamList?: unknown[];
  ClearPreviousAbility?: boolean;
}

interface InfiniteMonsterGroupRow {
  InfiniteMonsterGroupID: Id;
  MonsterList?: Id[];
  EliteGroup: Id;
}

interface PeakGroupRow {
  ID: Id;
  Title?: HashRef;
  PreLevelIDList?: Id[];
  BossLevelID: Id;
}

interface PeakConfigRow {
  ID: Id;
  Title?: HashRef;
  EventIDList?: Id[];
  DamageType?: unknown;
  TagList?: Id[];
  NormalTargetList?: unknown;
}

interface PeakBossRow {
  ID: Id;
  HardTitle?: HashRef;
  HardEventIDList?: Id[];
  HardTagList?: Id[];
  BuffList?: Id[];
  HardTarget?: unknown;
  ColorMedalTarget?: unknown;
}

interface BattleEventRow {
  BattleEventID: Id;
  AbilityList?: string[];
}

export interface EndgameDiagnosticSample {
  code: string;
  message: string;
  context: Record<string, string | number | undefined>;
}

export interface EndgameAudit {
  coreErrors: { count: number; samples: EndgameDiagnosticSample[] };
  warnings: { count: number; samples: EndgameDiagnosticSample[] };
  challengeObjectives?: EndgameDiagnosticSample[];
  inferredMonsterEliteFallbacks: number;
  mechanics: {
    characterConfigsMissing: number;
    abilityConfigsMissing: number;
  };
  stanceConversion: {
    totalOccurrences: number;
    resolvedInternal: number;
    missingInternal: number;
    resolvedDisplay: number;
    nonDivisibleByThree: number;
    conversionUnavailable: number;
    multiBarOccurrences: number;
    nonPositiveDisplay: number;
    minDisplayed?: DecimalString;
    maxDisplayed?: DecimalString;
    samples: Array<{
      mode: EndgameMode;
      monsterId: number;
      monsterTemplateId: number;
      name?: string;
      resolvedInternal?: DecimalString;
      displayedPerBar?: DecimalString;
      reason: string;
    }>;
  };
  summons: {
    configured: number;
    shared: number;
    unresolved: number;
    byMode: Record<EndgameMode, SummonCoverage>;
    diagnostics: SummonDiagnostic[];
    relationEvidence: SummonRelationEvidence[];
    stageBattleEvents: Array<{
      mode: EndgameMode;
      stageId: number;
      battleEventId: number;
      abilities: string[];
      found: boolean;
    }>;
  };
  mazeBuffs: MazeBuffResolutionAudit;
  asBossGuides: AsBossGuideAudit;
  modifierRelations: {
    moc: { memoryTurbulence: number; groupMismatches: number };
    pf: {
      groupBaseMechanics: number;
      encounterBaseMechanics: number;
      battleWillMechanics: number;
      cacophonyGroups: number;
      cacophonyOptions: number;
    };
    as: {
      aftertastes: number;
      axiomSets: number;
      axiomOptions: number;
      stageBindingMismatches: number;
    };
    aa: {
      traits: number;
      judgmentQuadrants: number;
      quadrantOptions: number;
      battleEventReferences: number;
    };
  };
  summary: EndgameManifestSummary;
}

/** Locale-neutral, in-memory Endgame semantic domain. Never persisted directly. */
export interface EndgameDomain {
  datasets: EndgameDatasetByMode;
  audit: EndgameAudit;
}

const MODES: EndgameMode[] = ['moc', 'pf', 'as', 'aa'];
const MAX_SAMPLES = 20;
const PF_ROUNDING_METADATA = {
  ordinary: 'half-up',
  leader: 'truncate',
  leaderRanks: ['LittleBoss', 'BigBoss']
} as const;

function integer(value: unknown, context: string): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new Error(`${context} 不是安全整数：${String(value)}`);
  return result;
}

export function buildUniqueIndex<T>(
  rows: readonly T[],
  keyOf: (row: T) => string | number,
  label: string
): Map<string, T> {
  const result = new Map<string, T>();
  for (const row of rows) {
    const key = String(keyOf(row));
    if (result.has(key)) throw new Error(`${label} 存在重复键：${key}`);
    result.set(key, row);
  }
  return result;
}

export function resolveEndgameSchedule(
  mode: 'moc' | 'pf' | 'as',
  group: Pick<ChallengeGroupRow, 'GroupID' | 'ScheduleDataID' | 'GlobalScheduleID'>,
  sources: readonly EndgameScheduleSource[],
  issues: Pick<Diagnostics, 'fail' | 'warn'>
): ResolvedEndgameSchedule | undefined {
  if (group.ScheduleDataID && group.GlobalScheduleID)
    issues.fail('ambiguous-schedule', 'Group 同时声明普通与 Global schedule 外键', {
      mode,
      groupId: group.GroupID,
      scheduleId: group.ScheduleDataID,
      globalScheduleId: group.GlobalScheduleID
    });
  const referenceId = group.GlobalScheduleID ?? group.ScheduleDataID;
  if (!referenceId) return undefined;
  const scheduleId = String(referenceId);
  const matches = sources.flatMap((source) => {
    if (group.GlobalScheduleID && source.kind !== 'global') return [];
    const schedule = source.schedules.get(scheduleId);
    return schedule ? [{ source, schedule }] : [];
  });
  if (!matches.length) {
    issues.warn('missing-schedule', 'Group schedule 外键无法解析', {
      mode,
      groupId: group.GroupID,
      scheduleId: referenceId
    });
    return undefined;
  }
  if (matches.length > 1)
    issues.fail('ambiguous-schedule', 'Group.ScheduleDataID 在多个 schedule source 中命中', {
      mode,
      groupId: group.GroupID,
      scheduleId: referenceId,
      sources: matches.map(({ source }) => source.kind).join(',')
    });
  const [{ source, schedule }] = matches;
  if (source.kind !== 'global')
    return {
      begin: (schedule as ScheduleRow).BeginTime,
      end: (schedule as ScheduleRow).EndTime,
      source: source.kind
    };
  const global = schedule as GlobalScheduleRow;
  const boundary = (
    boundaryKind: 'begin' | 'end',
    values: Array<string | undefined>
  ): string | undefined => {
    const explicit = [...new Set(values.map((value) => value?.trim()).filter(Boolean) as string[])];
    if (!explicit.length)
      issues.warn(
        'missing-schedule-boundary',
        'ScheduleDataGlobal 缺少显式时间边界，排期保持未知',
        {
          mode,
          groupId: group.GroupID,
          scheduleId: referenceId,
          boundary: boundaryKind
        }
      );
    if (explicit.length > 1)
      issues.warn(
        'conflicting-schedule-boundary',
        'ScheduleDataGlobal 时间边界存在冲突，排期保持未知',
        {
          mode,
          groupId: group.GroupID,
          scheduleId: referenceId,
          boundary: boundaryKind,
          values: explicit.join(',')
        }
      );
    return explicit.length === 1 ? explicit[0] : undefined;
  };
  const begin = boundary('begin', [global.BeginTime, global.GlobalBeginTime]);
  const end = boundary('end', [global.EndTime, global.GlobalEndTime]);
  if (!begin || !end) return undefined;
  return {
    begin,
    end,
    source: source.kind
  };
}

function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string | number): Map<string, T[]> {
  const result = new Map<string, T[]>();
  for (const row of rows) {
    const key = String(keyOf(row));
    result.set(key, [...(result.get(key) ?? []), row]);
  }
  return result;
}

class Diagnostics {
  private readonly warningKeys = new Set<string>();
  readonly warnings: EndgameDiagnosticSample[] = [];
  warningCount = 0;
  inferredMonsterEliteFallbacks = 0;
  characterConfigsMissing = 0;
  abilityConfigsMissing = 0;

  fail(code: string, message: string, context: EndgameDiagnosticSample['context']): never {
    const rendered = Object.entries(context)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${key}=${value}`)
      .join(', ');
    throw new Error(`[Endgame:${code}] ${message}${rendered ? ` (${rendered})` : ''}`);
  }

  warn(
    code: string,
    message: string,
    context: EndgameDiagnosticSample['context'],
    prioritizeSample = false
  ): void {
    const key = JSON.stringify([code, context]);
    if (this.warningKeys.has(key)) return;
    this.warningKeys.add(key);
    this.warningCount += 1;
    if (prioritizeSample) {
      this.warnings.unshift({ code, message, context });
      if (this.warnings.length > MAX_SAMPLES) this.warnings.pop();
    } else if (this.warnings.length < MAX_SAMPLES) {
      this.warnings.push({ code, message, context });
    }
  }
}

export function resolveStageInfiniteGroupId(
  mode: EndgameMode,
  stage: Pick<StageRow, 'StageID' | 'StageConfigData'>,
  contextData: Record<string, string | number | undefined>,
  hasInfiniteGroup: (id: number) => boolean,
  diagnostics: Pick<Diagnostics, 'fail' | 'warn'>
): number {
  const entries = stage.StageConfigData ?? [];
  const matches = entries.filter((entry) => entry.BFLIFKBEOPJ === '_StageInfiniteGroup');
  if (matches.length === 1)
    return integer(matches[0].MNDFOPKBHKP, 'StageConfigData._StageInfiniteGroup');

  // 4.6 mislabels the historical PF stage's group reference as a battle event.
  // Keep this inference tied to the exact observed row so other broken references fail.
  const battleEvents = entries
    .filter((entry) => entry.BFLIFKBEOPJ === '_CreateBattleEvent')
    .map((entry) => entry.MNDFOPKBHKP);
  if (
    matches.length === 0 &&
    mode === 'pf' &&
    contextData.groupId === 2003 &&
    contextData.configId === 20031 &&
    contextData.slot === 1 &&
    contextData.eventId === 30301011 &&
    stage.StageID === 30301011 &&
    battleEvents.length === 2 &&
    battleEvents.includes('30301011') &&
    battleEvents.includes('31001') &&
    hasInfiniteGroup(30301011)
  ) {
    diagnostics.warn(
      'historical-pf-infinite-group-inferred',
      '4.6 历史 PF 关卡缺少 _StageInfiniteGroup，临时使用同 ID 的 StageInfiniteGroup',
      { mode, ...contextData, stageId: stage.StageID, waveGroupId: 30301011 },
      true
    );
    return 30301011;
  }

  diagnostics.fail('invalid-infinite-group-reference', '关卡必须包含唯一 _StageInfiniteGroup', {
    mode,
    ...contextData,
    stageId: stage.StageID,
    referenceCount: matches.length
  });
}

interface Tables {
  monsterSkills: Record<string, unknown>[];
  schedules: Record<'moc' | 'pf' | 'as', ScheduleRow[]>;
  globalSchedules: GlobalScheduleRow[];
  groups: Record<'moc' | 'pf' | 'as', ChallengeGroupRow[]>;
  configs: Record<'moc' | 'pf' | 'as', ChallengeConfigRow[]>;
  tierces: Record<'moc' | 'pf' | 'as', TierceRow[]>;
  objectives: Record<EndgameObjectiveTable, ({ ID: number } & Record<string, unknown>)[]>;
  peakGroups: PeakGroupRow[];
  peakConfigs: PeakConfigRow[];
  peakBosses: PeakBossRow[];
  peakConstants: PeakCommonConstantRow[];
  planeEvents: PlaneEventRow[];
  stages: StageRow[];
  stageInvasions: StageInvasionRow[];
  stageInvasionBuffs: StageInvasionBuffRow[];
  monsters: MonsterRow[];
  templates: MonsterTemplateRow[];
  hardLevels: HardLevelRow[];
  elites: EliteRow[];
  infiniteElites: EliteRow[];
  infiniteGroups: InfiniteGroupRow[];
  infiniteWaves: InfiniteWaveRow[];
  infiniteMonsterGroups: InfiniteMonsterGroupRow[];
  storyGroupExtras: ChallengeStoryGroupExtraRow[];
  bossGroupExtras: ChallengeBossGroupExtraRow[];
  bossMazeExtras: ChallengeBossMazeExtraRow[];
  monsterGuides: MonsterGuideConfigRow[];
  monsterGuideTags: MonsterGuideTagRow[];
  extraEffects: ExtraEffectRow[];
  mazeBuffs: MazeBuffRow[];
  battleEvents: BattleEventRow[];
}

async function loadTables(root: string): Promise<Tables> {
  const names = ENDGAME_TABLE_NAMES;
  const loaded = await Promise.all(names.map((name) => readTable(root, name)));
  const table = Object.fromEntries(names.map((name, index) => [name, loaded[index]])) as Record<
    (typeof names)[number],
    never[]
  >;
  return {
    monsterSkills: table.MonsterSkillConfig,
    schedules: {
      moc: table.ScheduleDataChallengeMaze,
      pf: table.ScheduleDataChallengeStory,
      as: table.ScheduleDataChallengeBoss
    },
    globalSchedules: table.ScheduleDataGlobal,
    groups: {
      moc: table.ChallengeGroupConfig,
      pf: table.ChallengeStoryGroupConfig,
      as: table.ChallengeBossGroupConfig
    },
    configs: {
      moc: table.ChallengeMazeConfig,
      pf: table.ChallengeStoryMazeConfig,
      as: table.ChallengeBossMazeConfig
    },
    tierces: {
      moc: table.ChallengeMazeTierce,
      pf: table.ChallengeStoryMazeTierce,
      as: table.ChallengeBossMazeTierce
    },
    objectives: {
      ChallengeTargetConfig: table.ChallengeTargetConfig,
      ChallengeStoryTargetConfig: table.ChallengeStoryTargetConfig,
      ChallengeBossTargetConfig: table.ChallengeBossTargetConfig,
      BattleTargetConfig: table.BattleTargetConfig
    },
    peakGroups: table.ChallengePeakGroupConfig,
    peakConfigs: table.ChallengePeakConfig,
    peakBosses: table.ChallengePeakBossConfig,
    peakConstants: table.ChallengePeakCommonConst,
    planeEvents: table.PlaneEvent,
    stages: table.StageConfig,
    stageInvasions: table.StageInvasionConfig,
    stageInvasionBuffs: table.StageInvasionBuff,
    monsters: table.MonsterConfig,
    templates: table.MonsterTemplateConfig,
    hardLevels: table.HardLevelGroup,
    elites: table.EliteGroup,
    infiniteElites: table.InfiniteEliteGroup,
    infiniteGroups: table.StageInfiniteGroup,
    infiniteWaves: table.StageInfiniteWaveConfig,
    infiniteMonsterGroups: table.StageInfiniteMonsterGroup,
    storyGroupExtras: table.ChallengeStoryGroupExtra,
    bossGroupExtras: table.ChallengeBossGroupExtra,
    bossMazeExtras: table.ChallengeBossMazeExtra,
    monsterGuides: table.MonsterGuideConfig,
    monsterGuideTags: table.MonsterGuideTag,
    extraEffects: table.ExtraEffectConfig,
    mazeBuffs: table.MazeBuff,
    battleEvents: table.BattleEventConfig
  };
}

interface MechanicsScan {
  phaseCount?: number;
  sharedHp: boolean;
  restoresHp: boolean;
  locksHp: boolean;
  manipulatesHp: boolean;
  manipulatesStance: boolean;
  characterConfig?: string;
  abilityConfig?: string;
  abilityReferences: string[];
  complete: boolean;
}

const STANCE_RUNTIME_OPERATION_TYPES = new Set([
  'RPG.GameCore.LockStance',
  'RPG.GameCore.ResetStance',
  'RPG.GameCore.SetBossHPStanceChangeType',
  'RPG.GameCore.SetStanceCount',
  'RPG.GameCore.TriggerStanceCountDown'
]);

function collectOperationTypes(value: unknown, result: string[]): void {
  if (Array.isArray(value)) {
    for (const child of value) collectOperationTypes(child, result);
  } else if (value && typeof value === 'object') {
    const row = value as Record<string, unknown>;
    if (typeof row.$type === 'string') result.push(row.$type);
    for (const child of Object.values(row)) collectOperationTypes(child, result);
  }
}

function collectAbilityReferences(config: Record<string, unknown>): string[] {
  const values: string[] = [];
  for (const item of Array.isArray(config.AbilityList) ? config.AbilityList : [])
    if (typeof item === 'string' && item) values.push(item);
  for (const skill of Array.isArray(config.SkillAbilityList) ? config.SkillAbilityList : []) {
    if (!skill || typeof skill !== 'object') continue;
    for (const item of Array.isArray((skill as Record<string, unknown>).AbilityList)
      ? ((skill as Record<string, unknown>).AbilityList as unknown[])
      : [])
      if (typeof item === 'string' && item) values.push(item);
  }
  return [...new Set(values)].sort();
}

function companionAbilityPath(characterConfig: string): string {
  return characterConfig
    .replace('Config/ConfigCharacter/Monster/', 'Config/ConfigAbility/Monster/')
    .replace('_Config', '_Ability');
}

async function fileExists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

interface SummonDiagnostic {
  code: string;
  mode: EndgameMode;
  stageId: number;
  ownerId: number;
  targetId?: number;
  evidence?: string;
  count: number;
}

interface SummonRelationEvidence {
  occurrenceId: string;
  mode: EndgameMode;
  ownerId: number;
  targetId: number;
  legacyGuard: boolean;
  sharedGroups: ReturnType<typeof resolveSummonContext>['sharedGroups'];
}

const summarizeStatGap = (
  reason: EnemyStatUnavailableReason | 'non-terminating-unit-conversion'
) => {
  switch (reason) {
    case 'unbound-summon-task':
      return 'static-parser-gap';
    case 'unresolved-shared-membership':
      return 'shared-membership-review';
    case 'runtime-inheritance':
    case 'dynamic-summon-task':
      return 'runtime-dependent';
    case 'unbound-creation-task':
      return 'static-parser-gap';
    case 'missing-elite-group':
    case 'missing-base':
    case 'invalid-reference':
      return 'missing-or-invalid-reference';
    case 'ambiguous-elite-context':
      return 'ambiguous-static-context';
    default:
      return 'other';
  }
};

function summarizeSummons(
  dataset: EndgameDatasetByMode[EndgameMode],
  diagnostics: SummonDiagnostic[],
  relationEvidence: readonly SummonRelationEvidence[]
) {
  const summonerVariants = new Set<number>();
  const targetVariants = new Set<number>();
  const variantPairs = new Set<string>();
  const classified = new Map<string, number>();
  const counts = {
    presets: 0,
    declaredSummoners: 0,
    summoners: 0,
    candidates: 0,
    configured: 0,
    shared: 0,
    unresolved: 0,
    unresolvedSpeed: 0,
    unresolvedStance: 0,
    invalidReferences: 0
  };
  for (const { enemy } of endgamePlacements(dataset)) {
    counts.presets++;
    if (enemy.mechanics.summons.length) counts.declaredSummoners++;
    if (!enemy.summonTargets?.length) continue;
    counts.summoners++;
    summonerVariants.add(enemy.monsterId);
    for (const target of enemy.summonTargets) {
      counts.candidates++;
      counts[target.hp.status]++;
      if (target.speed.status === 'unavailable') counts.unresolvedSpeed++;
      if (target.toughness.display.status === 'unavailable') counts.unresolvedStance++;
      const reasons = [target.hp, target.speed, target.toughness.display].flatMap((stat) =>
        'reason' in stat ? [summarizeStatGap(stat.reason)] : []
      );
      for (const reason of new Set(reasons))
        classified.set(reason, (classified.get(reason) ?? 0) + 1);
      targetVariants.add(target.monsterId);
      variantPairs.add(`${enemy.monsterId}:${target.monsterId}`);
    }
  }
  counts.invalidReferences = diagnostics
    .filter(
      ({ mode, code }) =>
        mode === dataset.mode && ['invalid-summon-raw-id', 'invalid-summon-target'].includes(code)
    )
    .reduce((total, { count }) => total + count, 0);
  return {
    ...counts,
    summonerVariants: summonerVariants.size,
    targetVariants: targetVariants.size,
    variantPairs: variantPairs.size,
    affectedRelations: Object.fromEntries([...classified].sort(([a], [b]) => a.localeCompare(b))),
    legacyGuardRelations: relationEvidence.filter(
      (row) => row.mode === dataset.mode && row.legacyGuard
    ).length,
    diagnosticOccurrences: diagnostics
      .filter((row) => row.mode === dataset.mode)
      .reduce((sum, row) => sum + row.count, 0),
    taskOnlyVariantPairs: new Set(
      diagnostics
        .filter(
          (row) =>
            row.mode === dataset.mode && row.code === 'summon-task-target-outside-declaration'
        )
        .map((row) => `${row.ownerId}:${row.targetId}`)
    ).size
  };
}

type SummonCoverage = ReturnType<typeof summarizeSummons>;

export async function buildEndgameDomain(root: string): Promise<EndgameDomain> {
  const tables = await loadTables(root);
  const loadConfig = createEndgameConfigLoader(root);
  const resolvePhaseHp = createEnemyPhaseHpResolver(root, tables.monsterSkills, loadConfig);
  const inspectSummonTasks = createSummonTaskResolver(
    root,
    tables.monsterSkills,
    tables.battleEvents,
    loadConfig
  );
  const summonDiagnostics = new Map<string, SummonDiagnostic>();
  const summonRelationEvidence: SummonRelationEvidence[] = [];
  const diagnostics = new Diagnostics();
  const objectiveDiagnostics: EndgameDiagnosticSample[] = [];
  const reportObjective = (
    code: string,
    message: string,
    source: EndgameDiagnosticSample['context']
  ) => {
    objectiveDiagnostics.push({ code, message, context: source });
  };
  const objectives = createEndgameObjectiveResolver(tables.objectives, reportObjective);
  const context = (mode: EndgameMode, extra: Record<string, string | number | undefined>) => ({
    mode,
    ...extra
  });
  const challengeObjectivesFor = (
    mode: 'moc' | 'pf' | 'as',
    groupId: number,
    config: ChallengeConfigRow,
    tierce: TierceRow | undefined
  ) =>
    objectives.challenge(mode, config.ID, config.ChallengeTargetID, tierce, {
      mode,
      groupId,
      configId: config.ID
    });
  const resolveConfiguredStat = (
    label: 'Speed' | 'Stance',
    baseSource: unknown,
    instanceRatioSource: unknown,
    instanceValueSource: unknown,
    levelRatioSource: unknown,
    eliteRatioSource: unknown,
    contextData: EndgameDiagnosticSample['context']
  ): ResolvedEnemyStat => {
    try {
      const resolved = resolveEnemyConfiguredStat(label, {
        base: baseSource,
        instanceRatio: instanceRatioSource,
        instanceValue: instanceValueSource,
        levelRatio: levelRatioSource,
        eliteRatio: eliteRatioSource
      });
      if (resolved.status === 'unavailable')
        diagnostics.warn(
          `missing-${label.toLowerCase()}-base`,
          `${label}Base 缺失，无法生成当前实例属性`,
          contextData
        );
      return resolved;
    } catch (error) {
      diagnostics.warn(
        `invalid-${label.toLowerCase()}-base`,
        error instanceof Error ? error.message : `${label}Base 无法解析`,
        contextData
      );
      return { status: 'unavailable', reason: 'invalid-reference' };
    }
  };

  const resolveInternalStance = (
    baseSource: unknown,
    instanceRatioSource: unknown,
    instanceValueSource: unknown,
    levelRatioSource: unknown,
    eliteRatioSource: unknown,
    contextData: EndgameDiagnosticSample['context']
  ): ResolvedInternalStance => {
    try {
      const resolved = resolveEnemyInternalStance({
        base: baseSource,
        instanceRatio: instanceRatioSource,
        instanceValue: instanceValueSource,
        levelRatio: levelRatioSource,
        eliteRatio: eliteRatioSource
      });
      if (resolved.status === 'unavailable')
        diagnostics.warn(
          'missing-stance-base',
          'StanceBase 缺失，无法生成当前实例属性',
          contextData
        );
      return resolved;
    } catch (error) {
      diagnostics.warn(
        'invalid-stance-base',
        error instanceof Error ? error.message : 'StanceBase 无法解析',
        contextData
      );
      return { status: 'unavailable', reason: 'invalid-reference' };
    }
  };

  const stages = buildUniqueIndex(tables.stages, (row) => row.StageID, 'StageConfig.StageID');
  const voracityLevelFor = createVoracityResolver(
    tables.stageInvasions,
    tables.stageInvasionBuffs,
    tables.mazeBuffs,
    diagnostics
  );
  const monsters = buildUniqueIndex(
    tables.monsters,
    (row) => row.MonsterID,
    'MonsterConfig.MonsterID'
  );
  const templates = buildUniqueIndex(
    tables.templates,
    (row) => row.MonsterTemplateID,
    'MonsterTemplateConfig.MonsterTemplateID'
  );
  const hardLevels = buildUniqueIndex(
    tables.hardLevels,
    (row) => `${row.HardLevelGroup}:${row.Level}`,
    'HardLevelGroup.(group,level)'
  );
  const elites = buildUniqueIndex(tables.elites, (row) => row.EliteGroup, 'EliteGroup.EliteGroup');
  const infiniteElites = buildUniqueIndex(
    tables.infiniteElites,
    (row) => row.EliteGroup,
    'InfiniteEliteGroup.EliteGroup'
  );
  const infiniteGroups = buildUniqueIndex(
    tables.infiniteGroups,
    (row) => row.WaveGroupID,
    'StageInfiniteGroup.WaveGroupID'
  );
  const infiniteWaves = buildUniqueIndex(
    tables.infiniteWaves,
    (row) => row.InfiniteWaveID,
    'StageInfiniteWaveConfig.InfiniteWaveID'
  );
  const infiniteMonsterGroups = buildUniqueIndex(
    tables.infiniteMonsterGroups,
    (row) => row.InfiniteMonsterGroupID,
    'StageInfiniteMonsterGroup.InfiniteMonsterGroupID'
  );
  const planeEvents = groupBy(tables.planeEvents, (row) => row.EventID);
  const storyGroupExtras = buildUniqueIndex(
    tables.storyGroupExtras,
    (row) => row.GroupID,
    'ChallengeStoryGroupExtra.GroupID'
  );
  const bossGroupExtras = buildUniqueIndex(
    tables.bossGroupExtras,
    (row) => row.GroupID,
    'ChallengeBossGroupExtra.GroupID'
  );
  const battleEvents = buildUniqueIndex(
    tables.battleEvents,
    (row) => row.BattleEventID,
    'BattleEventConfig.BattleEventID'
  );
  // MazeBuff IDs may have multiple level rows; PF mechanic provenance only needs
  // their stable binding key, so retain every level instead of inventing a winner.
  const mazeBuffs = groupBy(tables.mazeBuffs, (row) => row.ID);
  const modifierRelations: EndgameAudit['modifierRelations'] = {
    moc: { memoryTurbulence: 0, groupMismatches: 0 },
    pf: {
      groupBaseMechanics: 0,
      encounterBaseMechanics: 0,
      battleWillMechanics: 0,
      cacophonyGroups: 0,
      cacophonyOptions: 0
    },
    as: { aftertastes: 0, axiomSets: 0, axiomOptions: 0, stageBindingMismatches: 0 },
    aa: { traits: 0, judgmentQuadrants: 0, quadrantOptions: 0, battleEventReferences: 0 }
  };
  const mazeBuffResolver = createMazeBuffResolver(tables.mazeBuffs, {
    fail: (code, message, diagnosticContext) => diagnostics.fail(code, message, diagnosticContext),
    warn: (code, message, diagnosticContext) => diagnostics.warn(code, message, diagnosticContext)
  });
  const asBossGuideResolver = createAsBossGuideResolver(
    {
      mazeExtras: tables.bossMazeExtras,
      guides: tables.monsterGuides,
      tags: tables.monsterGuideTags,
      extraEffects: tables.extraEffects
    },
    {
      warn: (code, message, diagnosticContext) =>
        diagnostics.warn(code, message, { mode: 'as', ...diagnosticContext })
    }
  );
  const provenance = (
    table: EndgameConfigProvenance['table'],
    ownerId: number,
    field: string,
    arrayIndex?: number
  ): EndgameConfigProvenance => ({
    table,
    ownerId,
    field,
    ...(arrayIndex === undefined ? {} : { arrayIndex })
  });
  const stableOptionIds = (
    ids: readonly number[],
    mode: EndgameMode,
    groupId: number,
    table: EndgameConfigProvenance['table'],
    ownerId: number,
    field: string
  ): Array<{ id: number; sourceIndex: number }> => {
    const seen = new Set<number>();
    const result: Array<{ id: number; sourceIndex: number }> = [];
    ids.forEach((id, sourceIndex) => {
      if (seen.has(id)) {
        diagnostics.warn(
          'duplicate-selectable-maze-buff',
          'selectable options 包含重复 MazeBuff ID',
          {
            mode,
            groupId,
            table,
            ownerId,
            field,
            arrayIndex: sourceIndex,
            mazeBuffId: id
          }
        );
        return;
      }
      seen.add(id);
      result.push({ id, sourceIndex });
    });
    if (result.length !== 3)
      diagnostics.warn('unexpected-selectable-option-count', '当前 selectable option 数量不是 3', {
        mode,
        groupId,
        table,
        ownerId,
        field,
        optionCount: result.length
      });
    return result;
  };
  const mechanicsByTemplate = new Map<number, Promise<MechanicsScan>>();

  type PfGroupMechanic = Pick<PureFictionWaveMechanic, 'hpParentChild' | 'killTransfer'>;
  const pfGroupMechanics = new Map<number, Promise<PfGroupMechanic>>();
  const abilityBodies = new Map<string, Promise<Record<string, unknown> | undefined>>();
  let battleEventLayouts: Promise<string[]> | undefined;

  const findAbilityBody = (abilityName: string): Promise<Record<string, unknown> | undefined> => {
    const cached = abilityBodies.get(abilityName);
    if (cached) return cached;
    const pending = (async () => {
      const directory = path.join(root, 'Config', 'ConfigAbility', 'BattleEvent');
      battleEventLayouts ??= readdir(directory).then((files) =>
        files.filter((file) => file.endsWith('.layout.json')).sort()
      );
      for (const layoutFile of await battleEventLayouts) {
        const relativeLayout = path.posix.join(
          'Config/ConfigAbility/BattleEvent',
          layoutFile.replaceAll('\\', '/')
        );
        const layout = await readRaw<Record<string, unknown>>(root, relativeLayout);
        if (!JSON.stringify(layout).includes(`"UniqueName":"${abilityName}"`)) continue;
        const relativeBody = relativeLayout.replace('.layout.json', '.json');
        if (!(await fileExists(path.join(root, relativeBody)))) return undefined;
        const body = await readRaw<Record<string, unknown>>(root, relativeBody);
        const definitions = Array.isArray(body.AbilityList) ? body.AbilityList : [];
        return definitions.some(
          (entry) =>
            !!entry &&
            typeof entry === 'object' &&
            (entry as Record<string, unknown>).Name === abilityName
        )
          ? body
          : undefined;
      }
      return undefined;
    })();
    abilityBodies.set(abilityName, pending);
    return pending;
  };

  const resolvePfGroupMechanic = (groupId: number): Promise<PfGroupMechanic> => {
    const cached = pfGroupMechanics.get(groupId);
    if (cached) return cached;
    const pending = (async (): Promise<PfGroupMechanic> => {
      const extra = storyGroupExtras.get(String(groupId));
      if (!extra) {
        const evidence: PureFictionMechanicEvidence = {
          status: 'unconfirmed',
          reason: 'missing-group-extra'
        };
        return { hpParentChild: evidence, killTransfer: evidence };
      }
      const bindingKeys = (extra.SubMazeBuffList ?? [])
        .flatMap((id) => mazeBuffs.get(String(id)) ?? [])
        .map((row) => row.InBattleBindingKey)
        .filter((value): value is string => !!value);
      const prefixes = [
        ...new Set(
          bindingKeys
            .map((value) => /^(FantasticStory_BaseAbility_\d+)/.exec(value)?.[1])
            .filter((value): value is string => !!value)
        )
      ];
      if (prefixes.length !== 1) {
        const evidence: PureFictionMechanicEvidence = {
          status: 'unconfirmed',
          reason: 'missing-binding-key'
        };
        return { hpParentChild: evidence, killTransfer: evidence };
      }
      const bindingKey = prefixes[0];
      const coreBuff = tables.mazeBuffs.find((row) => row.InBattleBindingKey === bindingKey);
      if (!coreBuff) {
        const evidence: PureFictionMechanicEvidence = {
          status: 'unconfirmed',
          reason: 'missing-core-maze-buff',
          bindingKey
        };
        return { hpParentChild: evidence, killTransfer: evidence };
      }
      const source = { bindingKey, sourceMazeBuffId: coreBuff.ID };
      const body = await findAbilityBody(bindingKey);
      if (!body) {
        const evidence: PureFictionMechanicEvidence = {
          status: 'unconfirmed',
          reason: 'ability-body-missing',
          ...source
        };
        return { hpParentChild: evidence, killTransfer: evidence };
      }
      const serialized = JSON.stringify(body);
      const hpParentChild: PureFictionMechanicEvidence = serialized.includes(
        'Modifier_FantasticStory_HPParentChild'
      )
        ? { status: 'resolved', ...source }
        : { status: 'unconfirmed', reason: 'mechanic-marker-missing', ...source };
      const hasKillTransferMarkers =
        serialized.includes('OnListenCharacterDie') &&
        serialized.includes('SetDynamicValueByProperty') &&
        serialized.includes('MaxHP') &&
        serialized.includes('DamageByAttackProperty') &&
        serialized.includes('TrueDamage');
      const killTransfer: PureFictionMechanicEvidence = {
        status: 'unconfirmed',
        reason: hasKillTransferMarkers
          ? 'percentage-expression-unresolved'
          : 'mechanic-marker-missing',
        ...source
      };
      return { hpParentChild, killTransfer };
    })();
    pfGroupMechanics.set(groupId, pending);
    return pending;
  };

  const scanMechanics = (template: MonsterTemplateRow): Promise<MechanicsScan> => {
    const cached = mechanicsByTemplate.get(template.MonsterTemplateID);
    if (cached) return cached;
    const pending = (async (): Promise<MechanicsScan> => {
      const result: MechanicsScan = {
        sharedHp: false,
        restoresHp: false,
        locksHp: false,
        manipulatesHp: false,
        manipulatesStance: false,
        abilityReferences: [],
        complete: true
      };
      if (!template.JsonConfig) {
        result.complete = false;
        diagnostics.characterConfigsMissing += 1;
        diagnostics.warn('missing-character-config-reference', '敌人模板没有 JsonConfig', {
          monsterTemplateId: template.MonsterTemplateID
        });
        return result;
      }
      result.characterConfig = template.JsonConfig;
      const character = await loadConfig(template.JsonConfig);
      if (!character) {
        result.complete = false;
        diagnostics.characterConfigsMissing += 1;
        diagnostics.warn('missing-character-config', '无法读取敌人角色配置', {
          monsterTemplateId: template.MonsterTemplateID,
          path: template.JsonConfig
        });
        return result;
      }
      const phaseCount = integer(character.MaxMonsterPhase ?? 0, 'MaxMonsterPhase');
      if (phaseCount > 0) result.phaseCount = phaseCount;
      result.abilityReferences = collectAbilityReferences(character);
      const abilityPath = companionAbilityPath(template.JsonConfig);
      const ability = await loadConfig(abilityPath);
      if (!ability) {
        result.complete = false;
        diagnostics.abilityConfigsMissing += 1;
        diagnostics.warn('missing-ability-config', '无法确定或读取 companion ability 配置', {
          monsterTemplateId: template.MonsterTemplateID,
          path: abilityPath
        });
        return result;
      }
      result.abilityConfig = abilityPath;
      const operationTypes: string[] = [];
      collectOperationTypes(ability, operationTypes);
      result.sharedHp = operationTypes.some((type) => type.endsWith('.DefineHPSharedGroup'));
      result.locksHp = operationTypes.some((type) => type.endsWith('LockHP'));
      result.manipulatesHp = operationTypes.some((type) =>
        /\.(?:SetHP|LockHP|DefineHPSharedGroup|ModifyHP|AddHP)$/.test(type)
      );
      result.manipulatesStance = operationTypes.some((type) =>
        STANCE_RUNTIME_OPERATION_TYPES.has(type)
      );
      const setHpNodes: Record<string, unknown>[] = [];
      const collectSetHp = (value: unknown): void => {
        if (Array.isArray(value)) for (const child of value) collectSetHp(child);
        else if (value && typeof value === 'object') {
          const row = value as Record<string, unknown>;
          if (row.$type === 'RPG.GameCore.SetHP') setHpNodes.push(row);
          for (const child of Object.values(row)) collectSetHp(child);
        }
      };
      collectSetHp(ability);
      result.restoresHp = setHpNodes.some((node) => {
        const ratio = (node.ModifyRatio as Record<string, unknown> | undefined)?.FixedValue;
        try {
          return decimalEquals(decimalOf(ratio, 'SetHP.ModifyRatio.FixedValue'), parseDecimal('1'));
        } catch {
          return false;
        }
      });
      return result;
    })();
    mechanicsByTemplate.set(template.MonsterTemplateID, pending);
    return pending;
  };

  const eliteTables: Record<EliteGroupTable, typeof elites> = {
    elite: elites,
    'infinite-elite': infiniteElites
  };
  const tablesForElite = (id: number) =>
    (Object.keys(eliteTables) as EliteGroupTable[]).filter((table) =>
      eliteTables[table].has(String(id))
    );

  const resolveElite = (
    mode: EndgameMode,
    eliteGroupId: number,
    contextSource: EliteContextSource,
    contextData: Record<string, string | number | undefined>
  ): { row: EliteRow; table: EliteGroupTable } => {
    const elite = elites.get(String(eliteGroupId));
    const infinite = infiniteElites.get(String(eliteGroupId));
    if (elite && infinite)
      diagnostics.fail('ambiguous-elite-group', 'EliteGroup 同时命中两张表', {
        ...context(mode, contextData),
        eliteGroupId
      });
    if (contextSource !== 'spawn-group' && infinite && !elite)
      diagnostics.fail('invalid-fixed-elite-source', '固定关卡 EliteGroup 只能来自 EliteGroup 表', {
        ...context(mode, contextData),
        eliteGroupId
      });
    if (!elite && !infinite)
      diagnostics.fail('missing-elite-group', '找不到 EliteGroup', {
        ...context(mode, contextData),
        eliteGroupId
      });
    return elite ? { row: elite, table: 'elite' } : { row: infinite!, table: 'infinite-elite' };
  };

  const buildOccurrenceStats = (
    template: MonsterTemplateRow,
    monster: MonsterRow,
    hard: HardLevelRow,
    elite: EliteRow,
    statContext: EndgameDiagnosticSample['context'],
    stanceRuntimeUnclear: boolean
  ): Pick<EnemyOccurrence, 'speed' | 'toughness'> => {
    const speed = resolveConfiguredStat(
      'Speed',
      template.SpeedBase,
      monster.SpeedModifyRatio,
      monster.SpeedModifyValue,
      hard.SpeedRatio,
      elite.SpeedRatio,
      statContext
    );
    const internalStance = resolveInternalStance(
      template.StanceBase,
      monster.StanceModifyRatio,
      monster.StanceModifyValue,
      hard.StanceRatio,
      elite.StanceRatio,
      statContext
    );
    const displayedToughness =
      internalStance.status === 'resolved'
        ? internalStanceToToughness(internalStance.resolvedInternal)
        : undefined;
    if (internalStance.status === 'resolved' && displayedToughness === undefined)
      diagnostics.warn(
        'non-terminating-stance-conversion',
        'resolved internal stance 无法精确换算为玩家韧性',
        { ...statContext, resolvedInternal: internalStance.resolvedInternal }
      );
    let barCount: number | undefined;
    if (template.StanceCount !== undefined) {
      barCount = integer(
        template.StanceCount,
        `MonsterTemplate ${template.MonsterTemplateID}.StanceCount`
      );
      if (barCount < 1)
        diagnostics.fail('invalid-stance-count', 'StanceCount 必须为正整数', {
          ...statContext,
          stanceCount: barCount
        });
    }
    return {
      speed,
      toughness: {
        internalStance,
        display:
          displayedToughness !== undefined
            ? { status: 'resolved', perBar: displayedToughness }
            : {
                status: 'unavailable',
                reason:
                  internalStance.status === 'unavailable'
                    ? internalStance.reason
                    : 'non-terminating-unit-conversion'
              },
        ...(barCount ? { barCount } : {}),
        runtimeStatus: stanceRuntimeUnclear ? 'runtime-unclear' : 'static'
      }
    };
  };

  const buildOccurrence = async (
    mode: EndgameMode,
    stage: StageRow,
    monsterId: number,
    contextualEliteGroupId: number | undefined,
    contextSource: Exclude<EliteContextSource, 'monster-fallback'>,
    contextData: Record<string, string | number | undefined>,
    hasExternalMechanics: boolean,
    pfHpModifier?: PureFictionWaveMechanic['hpModifier']
  ): Promise<EnemyOccurrence> => {
    const monster =
      monsters.get(String(monsterId)) ??
      diagnostics.fail('missing-monster', '找不到实际 MonsterID', {
        ...context(mode, contextData),
        stageId: stage.StageID,
        monsterId
      });
    const template =
      templates.get(String(monster.MonsterTemplateID)) ??
      diagnostics.fail('missing-monster-template', 'MonsterID 引用了不存在的模板', {
        ...context(mode, contextData),
        stageId: stage.StageID,
        monsterId,
        monsterTemplateId: monster.MonsterTemplateID
      });
    const hard =
      hardLevels.get(`${stage.HardLevelGroup}:${stage.Level}`) ??
      diagnostics.fail('missing-hard-level', '找不到 HardLevelGroup 与 Level 组合', {
        ...context(mode, contextData),
        stageId: stage.StageID,
        hardLevelGroup: stage.HardLevelGroup,
        level: stage.Level
      });

    let eliteGroupId = contextualEliteGroupId;
    let actualContextSource: EliteContextSource = contextSource;
    let confidence: 'verified' | 'inferred' = 'verified';
    if (!eliteGroupId) {
      eliteGroupId = monster.EliteGroup;
      actualContextSource = 'monster-fallback';
      confidence = 'inferred';
      if (!eliteGroupId)
        diagnostics.fail('missing-elite-context', '关卡和 MonsterConfig 均未提供 EliteGroup', {
          ...context(mode, contextData),
          stageId: stage.StageID,
          monsterId
        });
      diagnostics.inferredMonsterEliteFallbacks += 1;
    }
    const resolvedEliteGroupId =
      eliteGroupId ?? diagnostics.fail('missing-elite-context', '无法确定 EliteGroup', contextData);
    const elite = resolveElite(mode, resolvedEliteGroupId, actualContextSource, {
      ...contextData,
      stageId: stage.StageID,
      monsterId
    });
    const hpFactors = resolveEndgameHpBase(
      template.HPBase,
      monster.HPModifyRatio,
      hard.HPRatio,
      elite.row.HPRatio
    );
    const { baseEncounterMaxHpPerBar } = hpFactors;
    const finalHp =
      mode === 'pf' && pfHpModifier
        ? resolvePureFictionFinalHp({
            ...hpFactors,
            rank: template.Rank,
            modifier: pfHpModifier
          }).final
        : {
            status: 'resolved' as const,
            maxHpPerBar: baseEncounterMaxHpPerBar,
            source: 'base-encounter' as const,
            rounding: 'display-half-up' as const
          };
    const scan = await scanMechanics(template);
    const phases = await resolvePhaseHp(monster, template, finalHp);
    const statContext = {
      ...context(mode, contextData),
      stageId: stage.StageID,
      monsterId,
      monsterTemplateId: template.MonsterTemplateID
    };
    const configuredStats = buildOccurrenceStats(
      template,
      monster,
      hard,
      elite.row,
      statContext,
      !scan.complete || scan.manipulatesStance
    );
    const occurrenceScope = `${mode}:group:${String(contextData.groupId)}:encounter:${String(contextData.configId)}:variant:${String(contextData.variant ?? '')}:slot:${String(contextData.slot)}:stage:${stage.StageID}`;
    const occurrenceId =
      contextSource === 'stage'
        ? `${occurrenceScope}:fixed:${String(contextData.wave)}:position:${String(contextData.position)}:monster:${monsterId}`
        : `${occurrenceScope}:spawn:${String(contextData.waveId)}:group:${String(contextData.monsterGroupId)}:position:${String(contextData.position)}:monster:${monsterId}`;
    const reportedSummonIssues = new Set<string>();
    const report = (code: string, targetId?: number, evidence?: string) => {
      const key = `${mode}:${stage.StageID}:${code}:${monsterId}:${targetId ?? ''}:${evidence ?? ''}`;
      if (reportedSummonIssues.has(key)) return;
      reportedSummonIssues.add(key);
      const current = summonDiagnostics.get(key);
      if (current) current.count++;
      else
        summonDiagnostics.set(key, {
          code,
          mode,
          stageId: stage.StageID,
          ownerId: monsterId,
          ...(evidence ? { evidence } : {}),
          ...(targetId !== undefined ? { targetId } : {}),
          count: 1
        });
    };
    const summonEnabled = supportsEndgameSummons(
      mode,
      contextSource === 'stage' ? 'fixed' : 'spawn-sequence'
    );
    const summons = (monster.SummonIDList ?? []).flatMap((id) => {
      if (!summonEnabled || Number.isSafeInteger(id)) return [integer(id, 'SummonIDList')];
      report('invalid-summon-raw-id');
      return [];
    });
    const summonTargets: SummonedEnemyOccurrence[] = [];
    if (summonEnabled && summons.length) {
      const evidence = await inspectSummonTasks(monster, template.JsonConfig);
      for (const ability of evidence.unboundAbilities ?? [])
        report('summon-missing-battle-ability', undefined, ability);
      for (const task of evidence.tasks) {
        if (task.targetId === undefined)
          report(
            'summon-task-selector-unbound',
            undefined,
            `${task.file}#${task.name}${task.hash ? `:${task.hash}` : ''}`
          );
        else if (!summons.includes(task.targetId))
          report(
            'summon-task-target-outside-declaration',
            task.targetId,
            `${task.file}#${task.name}`
          );
      }
      if (evidence.missingGuard) report('summon-evidence-guard-mismatch');
      const ids = directSummonIds(
        summons,
        monsterId,
        evidence,
        (id) => {
          const candidate = monsters.get(String(id));
          return !!candidate && templates.has(String(candidate.MonsterTemplateID));
        },
        report
      );
      for (const id of ids) {
        const target = monsters.get(String(id))!;
        const targetTemplate = templates.get(String(target.MonsterTemplateID))!;
        const policy = resolveSummonContext(
          monsterId,
          id,
          { id: resolvedEliteGroupId, table: elite.table },
          evidence,
          tablesForElite
        );
        if (policy.sharedGroups.length || policy.legacyGuard)
          summonRelationEvidence.push({
            occurrenceId,
            mode,
            ownerId: monsterId,
            targetId: id,
            legacyGuard: policy.legacyGuard,
            sharedGroups: policy.sharedGroups
          });
        const targetScan = await scanMechanics(targetTemplate);
        for (const code of policy.contextDiagnostics) report(code, id);
        const candidateStats = policy.eliteCandidates.map(({ id: group, table }) => {
          const targetElite = table && eliteTables[table].get(String(group));
          if (!targetElite) return undefined;
          let hp;
          try {
            hp = resolveEndgameHpBase(
              targetTemplate.HPBase,
              target.HPModifyRatio,
              hard.HPRatio,
              targetElite.HPRatio
            );
          } catch {
            report('invalid-summon-hp-input', id);
          }
          return {
            hp,
            ...buildOccurrenceStats(
              targetTemplate,
              target,
              hard,
              targetElite,
              {
                ...statContext,
                monsterId: id,
                monsterTemplateId: target.MonsterTemplateID
              },
              !targetScan.complete || targetScan.manipulatesStance
            )
          };
        });
        const resolved = selectSummonStats(policy, candidateStats);
        if (resolved.hp.status === 'configured') {
          const phases = await resolvePhaseHp(target, targetTemplate, {
            status: 'resolved',
            source: 'base-encounter',
            rounding: 'display-half-up',
            maxHpPerBar: resolved.hp.factors.baseEncounterMaxHpPerBar
          });
          if (phases) resolved.hp.phases = phases;
        } else if (resolved.hp.status === 'unresolved')
          report(`summon-hp-${resolved.hp.reason}`, id);
        if (resolved.speed.status === 'unavailable')
          report(`summon-speed-${resolved.speed.reason}`, id);
        if (resolved.toughness.display.status === 'unavailable')
          report(`summon-toughness-${resolved.toughness.display.reason}`, id);
        const voracityLevel = voracityLevelFor(stage.StageID, id);
        summonTargets.push({
          monsterId: id,
          monsterTemplateId: target.MonsterTemplateID,
          ...(voracityLevel !== undefined ? { voracityLevel } : {}),
          context: {
            level: stage.Level,
            hardLevelGroup: stage.HardLevelGroup,
            source: 'summoner-occurrence',
            eliteContextSource: actualContextSource,
            eliteCandidates: policy.eliteCandidates,
            eliteSelection: policy.eliteSelection,
            confidence: 'inferred',
            ...(policy.evidence.length ? { evidence: policy.evidence } : {})
          },
          ...resolved
        });
      }
    }
    const unclear =
      !scan.complete ||
      (scan.phaseCount ?? 1) > 1 ||
      summons.length > 0 ||
      scan.sharedHp ||
      scan.restoresHp ||
      scan.locksHp ||
      scan.manipulatesHp ||
      hasExternalMechanics;
    const mechanics: EnemyMechanics = {
      ...(scan.phaseCount ? { phaseCount: scan.phaseCount } : {}),
      summons,
      sharedHp: scan.sharedHp,
      restoresHp: scan.restoresHp,
      locksHp: scan.locksHp,
      manipulatesHp: scan.manipulatesHp,
      ...(scan.characterConfig ? { characterConfig: scan.characterConfig } : {}),
      ...(scan.abilityConfig ? { abilityConfig: scan.abilityConfig } : {}),
      abilityReferences: scan.abilityReferences,
      ...(unclear || finalHp.status === 'unresolved'
        ? {}
        : { effectiveTotalHp: finalHp.maxHpPerBar }),
      effectiveTotalHpStatus:
        unclear || finalHp.status === 'unresolved' ? 'runtime-unclear' : 'static'
    };
    const voracityLevel = voracityLevelFor(stage.StageID, monsterId);
    return {
      occurrenceId,
      ...(voracityLevel !== undefined ? { voracityLevel } : {}),
      monsterId,
      monsterTemplateId: monster.MonsterTemplateID,
      hp: {
        ...hpFactors,
        final: finalHp,
        ...(phases ? { phases } : {}),
        eliteGroupId: resolvedEliteGroupId,
        eliteGroupTable: elite.table,
        eliteContextSource: actualContextSource,
        eliteContextConfidence: confidence
      },
      ...configuredStats,
      mechanics,
      ...(summonTargets.length ? { summonTargets } : {})
    };
  };

  const stageBattleEvents = new Map<
    string,
    EndgameDomain['audit']['summons']['stageBattleEvents'][number]
  >();

  const resolveStage = (
    mode: EndgameMode,
    eventId: number,
    contextData: Record<string, string | number | undefined>
  ): StageRow => {
    const candidates = planeEvents.get(String(eventId)) ?? [];
    const stageIds = [...new Set(candidates.map((row) => row.StageID).filter(Boolean))] as number[];
    if (stageIds.length !== 1)
      diagnostics.fail('invalid-plane-event', 'EventID 必须解析到唯一 StageID', {
        ...context(mode, contextData),
        eventId,
        resolvedStageCount: stageIds.length
      });
    const stage =
      stages.get(String(stageIds[0])) ??
      diagnostics.fail('missing-stage', 'PlaneEvent 引用了不存在的 StageID', {
        ...context(mode, contextData),
        eventId,
        stageId: stageIds[0]
      });
    if (mode === 'aa' || mode === 'as')
      for (const entry of stage.StageConfigData ?? []) {
        if (entry.BFLIFKBEOPJ !== '_CreateBattleEvent') continue;
        for (const token of String(entry.MNDFOPKBHKP).split(/[;,|]/)) {
          const battleEventId = Number(token.trim());
          if (!Number.isSafeInteger(battleEventId) || battleEventId <= 0) continue;
          const battleEvent = battleEvents.get(String(battleEventId));
          stageBattleEvents.set(`${mode}:${stage.StageID}:${battleEventId}`, {
            mode,
            stageId: stage.StageID,
            battleEventId,
            abilities: battleEvent?.AbilityList ?? [],
            found: !!battleEvent
          });
        }
      }
    return stage;
  };

  const stageAbilityNames = (stage: StageRow): string[] =>
    (stage.StageAbilityConfig ?? []).flatMap((entry) => {
      if (typeof entry === 'string' && entry) return [entry];
      if (entry && typeof entry === 'object') return [JSON.stringify(entry)];
      return [];
    });

  const previewMonsterIds = (stage: StageRow): number[] =>
    (stage.MonsterList ?? []).flatMap((wave) =>
      Object.entries(wave)
        .sort(
          ([left], [right]) => Number(left.replace(/\D/g, '')) - Number(right.replace(/\D/g, ''))
        )
        .map(([, id]) => integer(id, 'StageConfig.MonsterList'))
        .filter((id) => id > 0)
    );

  const buildFixedStage = async (
    mode: EndgameMode,
    eventId: number,
    contextData: Record<string, string | number | undefined>
  ): Promise<EndgameStage> => {
    const stage = resolveStage(mode, eventId, contextData);
    const abilities = stageAbilityNames(stage);
    const waves = await Promise.all(
      (stage.MonsterList ?? []).map(async (wave, index) => ({
        wave: index + 1,
        enemies: await Promise.all(
          Object.entries(wave)
            .sort(
              ([left], [right]) =>
                Number(left.replace(/\D/g, '')) - Number(right.replace(/\D/g, ''))
            )
            .map(([, id]) => integer(id, 'StageConfig.MonsterList'))
            .filter((id) => id > 0)
            .map((monsterId, position) =>
              buildOccurrence(
                mode,
                stage,
                monsterId,
                stage.EliteGroup,
                'stage',
                { ...contextData, eventId, wave: index + 1, position: position + 1 },
                abilities.length > 0
              )
            )
        )
      }))
    );
    return {
      eventId,
      stageId: stage.StageID,
      level: integer(stage.Level, 'StageConfig.Level'),
      hardLevelGroup: integer(stage.HardLevelGroup, 'StageConfig.HardLevelGroup'),
      stageAbilities: abilities,
      previewMonsterIds: previewMonsterIds(stage),
      waveModel: { kind: 'fixed', waves }
    };
  };

  const buildSpawnStage = async (
    mode: EndgameMode,
    eventId: number,
    contextData: Record<string, string | number | undefined>
  ): Promise<EndgameStage> => {
    const stage = resolveStage(mode, eventId, contextData);
    const waveGroupId = resolveStageInfiniteGroupId(
      mode,
      stage,
      { ...contextData, eventId },
      (id) => infiniteGroups.has(String(id)),
      diagnostics
    );
    const waveGroup =
      infiniteGroups.get(String(waveGroupId)) ??
      diagnostics.fail('missing-infinite-group', '找不到 StageInfiniteGroup', {
        ...context(mode, contextData),
        eventId,
        stageId: stage.StageID,
        waveGroupId
      });
    const abilities = stageAbilityNames(stage);
    const waves: SpawnWave[] = [];
    for (const waveId of waveGroup.WaveIDList ?? []) {
      const wave =
        infiniteWaves.get(String(waveId)) ??
        diagnostics.fail('missing-infinite-wave', '找不到 StageInfiniteWaveConfig', {
          ...context(mode, contextData),
          stageId: stage.StageID,
          waveGroupId,
          waveId
        });
      const params: SpawnWaveParam[] = (wave.ParamList ?? []).map((value, index) => {
        try {
          return decimalOf(value, `InfiniteWave ${waveId}.ParamList[${index}]`);
        } catch (error) {
          return {
            status: 'invalid',
            reason:
              error instanceof Error && error.message.includes('缺少 Value')
                ? 'missing-decimal-value'
                : 'invalid-decimal-value'
          };
        }
      });
      const pfHpModifier =
        mode === 'pf' ? resolvePureFictionHpModifier(wave.Ability, params) : undefined;
      if (pfHpModifier?.status === 'unresolved')
        diagnostics.warn('unresolved-pf-wave-hp', 'PF 波次 HP modifier 无法可靠解析', {
          ...context(mode, contextData),
          eventId,
          stageId: stage.StageID,
          waveId,
          ability: wave.Ability,
          reason: pfHpModifier.reason
        });
      let pureFictionMechanic: PureFictionWaveMechanic | undefined;
      if (mode === 'pf') {
        const groupId = integer(contextData.groupId, 'PF context.groupId');
        const groupMechanic = await resolvePfGroupMechanic(groupId);
        pureFictionMechanic = {
          hpModifier: pfHpModifier!,
          rounding: PF_ROUNDING_METADATA,
          ...groupMechanic
        };
        for (const [mechanic, evidence] of [
          ['hp-parent-child', groupMechanic.hpParentChild],
          ['kill-transfer', groupMechanic.killTransfer]
        ] as const)
          if (evidence.status === 'unconfirmed' && evidence.reason === 'ability-body-missing')
            diagnostics.warn(
              `unconfirmed-pf-${mechanic}`,
              `PF ${mechanic} 的当前 ability body 缺失，保留为 unconfirmed`,
              {
                groupId,
                bindingKey: evidence.bindingKey,
                sourceMazeBuffId: evidence.sourceMazeBuffId
              }
            );
      }
      const monsterGroups = [];
      for (const monsterGroupId of wave.MonsterGroupIDList ?? []) {
        const monsterGroup =
          infiniteMonsterGroups.get(String(monsterGroupId)) ??
          diagnostics.fail('missing-infinite-monster-group', '找不到 StageInfiniteMonsterGroup', {
            ...context(mode, contextData),
            stageId: stage.StageID,
            waveId,
            monsterGroupId
          });
        const orderedEnemies = await Promise.all(
          (monsterGroup.MonsterList ?? []).map((monsterId, position) =>
            buildOccurrence(
              mode,
              stage,
              integer(monsterId, 'StageInfiniteMonsterGroup.MonsterList'),
              integer(monsterGroup.EliteGroup, 'StageInfiniteMonsterGroup.EliteGroup'),
              'spawn-group',
              {
                ...contextData,
                eventId,
                waveId,
                monsterGroupId,
                position: position + 1
              },
              abilities.length > 0 || !!wave.Ability,
              pfHpModifier
            )
          )
        );
        monsterGroups.push({ monsterGroupId, orderedEnemies });
      }
      waves.push({
        waveId,
        monsterGroups,
        ...(wave.MaxMonsterCount === undefined
          ? {}
          : { maxMonsterCount: integer(wave.MaxMonsterCount, 'MaxMonsterCount') }),
        ...(wave.MaxTeammateCount === undefined
          ? {}
          : { maxTeammateCount: integer(wave.MaxTeammateCount, 'MaxTeammateCount') }),
        ...(wave.Ability ? { ability: wave.Ability } : {}),
        params,
        ...(wave.ClearPreviousAbility === undefined
          ? {}
          : { clearPreviousAbility: wave.ClearPreviousAbility }),
        ...(pureFictionMechanic ? { pureFictionMechanic } : {})
      });
    }
    return {
      eventId,
      stageId: stage.StageID,
      level: integer(stage.Level, 'StageConfig.Level'),
      hardLevelGroup: integer(stage.HardLevelGroup, 'StageConfig.HardLevelGroup'),
      stageAbilities: abilities,
      previewMonsterIds: previewMonsterIds(stage),
      waveModel: { kind: 'spawn-sequence', waveGroupId, waves }
    };
  };

  const buildSlots = async (
    mode: EndgameMode,
    sources: EndgameSlotSource[],
    contextData: Record<string, string | number | undefined>
  ): Promise<EndgameBattleSlot[]> =>
    Promise.all(
      resolveEndgameSlots(sources, context(mode, contextData), diagnostics).map(
        async ({ events, slot, recommendedElements }) => ({
          slot,
          recommendedElements,
          stages: await Promise.all(
            events.map((eventId) =>
              mode === 'pf' || mode === 'aa'
                ? buildSpawnStage(mode, eventId, { ...contextData, slot })
                : buildFixedStage(mode, eventId, { ...contextData, slot })
            )
          )
        })
      )
    );

  const tierceFor = (
    mode: 'moc' | 'pf' | 'as',
    group: ChallengeGroupRow,
    tierces: Map<string, TierceRow>,
    configRows: ChallengeConfigRow[]
  ): TierceRow | undefined => {
    const tierce = group.TierceID ? tierces.get(String(group.TierceID)) : undefined;
    if (group.TierceID && !tierce)
      diagnostics.fail('missing-tierce', 'Group.TierceID 无法解析', {
        mode,
        groupId: group.GroupID,
        tierceId: group.TierceID
      });
    if (tierce && !configRows.some((row) => row.ID === tierce.DLCKKJFMJOB))
      diagnostics.fail('invalid-tierce-parent', 'Tierce 父配置不属于当前 Group', {
        mode,
        groupId: group.GroupID,
        tierceId: group.TierceID,
        parentConfigId: tierce.DLCKKJFMJOB
      });
    return tierce;
  };
  const sortedConfigsByGroup = (mode: 'moc' | 'pf' | 'as') =>
    groupBy(tables.configs[mode], (row) => row.GroupID);
  const sortedConfigs = (
    configsByGroup: Map<string, ChallengeConfigRow[]>,
    groupId: number
  ): ChallengeConfigRow[] =>
    [...(configsByGroup.get(String(groupId)) ?? [])].sort(
      (a, b) => (a.Floor ?? a.ID) - (b.Floor ?? b.ID)
    );
  const peakSlotSource = (
    config: PeakConfigRow,
    events: number[] | undefined
  ): EndgameSlotSource => ({
    events,
    table: 'ChallengePeakConfig',
    rowId: config.ID,
    field: 'DamageType',
    damageTypes: config.DamageType
  });

  const datasets = {} as EndgameDatasetByMode;

  {
    const mode = 'moc' as const;
    const scheduleSources: EndgameScheduleSource[] = [
      {
        kind: 'challenge-maze',
        schedules: buildUniqueIndex(tables.schedules.moc, (row) => row.ID, 'moc schedule')
      },
      {
        kind: 'global',
        schedules: buildUniqueIndex(tables.globalSchedules, (row) => row.ID, 'global schedule')
      }
    ];
    const configsByGroup = sortedConfigsByGroup(mode);
    const tierces = buildUniqueIndex(tables.tierces.moc, (row) => row.PHFMCACHFIJ, 'moc tierce');
    const groups: MocGroup[] = [];
    for (const group of [...tables.groups.moc].sort((a, b) => a.GroupID - b.GroupID)) {
      const configRows = sortedConfigs(configsByGroup, group.GroupID);
      const tierce = tierceFor(mode, group, tierces, configRows);
      const encounters: MocEncounter[] = [];
      for (const config of configRows) {
        const encounterMazeBuffId =
          config.MazeBuffID ??
          diagnostics.fail('missing-moc-memory-turbulence', 'MoC encounter 缺少 MazeBuffID', {
            mode,
            groupId: group.GroupID,
            configId: config.ID
          });
        if (group.MazeBuffID && group.MazeBuffID !== encounterMazeBuffId) {
          modifierRelations.moc.groupMismatches += 1;
          diagnostics.warn(
            'moc-group-encounter-maze-buff-mismatch',
            'MoC group 与 encounter MazeBuffID 不一致',
            {
              mode,
              groupId: group.GroupID,
              configId: config.ID,
              groupMazeBuffId: group.MazeBuffID,
              encounterMazeBuffId
            }
          );
        }
        const memoryTurbulence: MocMemoryTurbulence = {
          buff: mazeBuffResolver.resolve(encounterMazeBuffId, {
            requireDisplay: true,
            context: {
              mode,
              groupId: group.GroupID,
              configId: config.ID,
              table: 'ChallengeMazeConfig',
              field: 'MazeBuffID'
            }
          }),
          provenance: provenance('ChallengeMazeConfig', config.ID, 'MazeBuffID'),
          ...(group.MazeBuffID
            ? {
                groupReference: {
                  mazeBuffId: group.MazeBuffID,
                  provenance: provenance('ChallengeGroupConfig', group.GroupID, 'MazeBuffID')
                }
              }
            : {})
        };
        modifierRelations.moc.memoryTurbulence += 1;
        encounters.push({
          id: String(config.ID),
          configId: config.ID,
          nameSource: neutralTextSource(config.Name),
          ...(config.Floor === undefined ? {} : { ordinal: config.Floor }),
          variant: 'floor',
          challengeObjectives: challengeObjectivesFor(mode, group.GroupID, config, tierce),
          battles: await buildSlots(mode, challengeSlotSources(mode, config, tierce), {
            groupId: group.GroupID,
            configId: config.ID
          }),
          memoryTurbulence
        });
      }
      const schedule = resolveEndgameSchedule(mode, group, scheduleSources, diagnostics);
      groups.push({
        mode,
        groupId: group.GroupID,
        nameSource: neutralTextSource(group.GroupName),
        ...(schedule ? { schedule: { begin: schedule.begin, end: schedule.end } } : {}),
        encounters
      });
    }
    datasets.moc = { schemaVersion: ENDGAME_SCHEMA_VERSION, mode, groups };
  }

  {
    const mode = 'pf' as const;
    const scheduleSources: EndgameScheduleSource[] = [
      {
        kind: 'challenge-story',
        schedules: buildUniqueIndex(tables.schedules.pf, (row) => row.ID, 'pf schedule')
      }
    ];
    const configsByGroup = sortedConfigsByGroup(mode);
    const tierces = buildUniqueIndex(tables.tierces.pf, (row) => row.PHFMCACHFIJ, 'pf tierce');
    const groups: PureFictionGroup[] = [];
    for (const group of [...tables.groups.pf].sort((a, b) => a.GroupID - b.GroupID)) {
      const configRows = sortedConfigs(configsByGroup, group.GroupID);
      const tierce = tierceFor(mode, group, tierces, configRows);
      const extra =
        storyGroupExtras.get(String(group.GroupID)) ??
        diagnostics.fail('missing-pf-group-extra', 'PF group 缺少 ChallengeStoryGroupExtra', {
          mode,
          groupId: group.GroupID
        });
      const groupBaseMechanic = group.MazeBuffID
        ? (() => {
            const buff = mazeBuffResolver.resolve(group.MazeBuffID!, {
              requireDisplay: false,
              context: {
                mode,
                groupId: group.GroupID,
                table: 'ChallengeStoryGroupConfig',
                field: 'MazeBuffID'
              }
            });
            modifierRelations.pf.groupBaseMechanics += 1;
            return {
              mazeBuffId: group.MazeBuffID!,
              ...(buff.nameSource && buff.descriptionSource ? { display: buff } : {}),
              provenance: provenance('ChallengeStoryGroupConfig', group.GroupID, 'MazeBuffID')
            } satisfies PureFictionBaseMechanic;
          })()
        : undefined;
      const battleWillMechanics: PureFictionBattleWillMechanic[] = (
        extra.SubMazeBuffList ?? []
      ).map((id, arrayIndex) => ({
        buff: mazeBuffResolver.resolve(id, {
          requireDisplay: true,
          context: {
            mode,
            groupId: group.GroupID,
            table: 'ChallengeStoryGroupExtra',
            field: 'SubMazeBuffList',
            arrayIndex
          }
        }),
        provenance: provenance(
          'ChallengeStoryGroupExtra',
          group.GroupID,
          'SubMazeBuffList',
          arrayIndex
        )
      }));
      modifierRelations.pf.battleWillMechanics += battleWillMechanics.length;
      const optionIds = stableOptionIds(
        extra.BuffList ?? [],
        mode,
        group.GroupID,
        'ChallengeStoryGroupExtra',
        group.GroupID,
        'BuffList'
      );
      if (!optionIds.length)
        diagnostics.fail('missing-pf-cacophony', 'PF group 缺少荒腔走板 options', {
          mode,
          groupId: group.GroupID
        });
      const cacophony: PureFictionCacophony = {
        key: `pf:${group.GroupID}:BuffList`,
        selectCount: 1,
        options: optionIds.map(({ id, sourceIndex }, order) => ({
          order: order + 1,
          buff: mazeBuffResolver.resolve(id, {
            requireDisplay: true,
            context: {
              mode,
              groupId: group.GroupID,
              table: 'ChallengeStoryGroupExtra',
              field: 'BuffList',
              arrayIndex: sourceIndex
            }
          }),
          provenance: provenance('ChallengeStoryGroupExtra', group.GroupID, 'BuffList', sourceIndex)
        })),
        provenance: provenance('ChallengeStoryGroupExtra', group.GroupID, 'BuffList')
      };
      modifierRelations.pf.cacophonyGroups += 1;
      modifierRelations.pf.cacophonyOptions += cacophony.options.length;
      const encounters: PureFictionEncounter[] = [];
      for (const config of configRows) {
        const baseMechanic = config.MazeBuffID
          ? (() => {
              const buff = mazeBuffResolver.resolve(config.MazeBuffID!, {
                requireDisplay: false,
                context: {
                  mode,
                  groupId: group.GroupID,
                  configId: config.ID,
                  table: 'ChallengeStoryMazeConfig',
                  field: 'MazeBuffID'
                }
              });
              modifierRelations.pf.encounterBaseMechanics += 1;
              return {
                mazeBuffId: config.MazeBuffID!,
                ...(buff.nameSource && buff.descriptionSource ? { display: buff } : {}),
                provenance: provenance('ChallengeStoryMazeConfig', config.ID, 'MazeBuffID')
              } satisfies PureFictionBaseMechanic;
            })()
          : undefined;
        encounters.push({
          id: String(config.ID),
          configId: config.ID,
          nameSource: neutralTextSource(config.Name),
          ...(config.Floor === undefined ? {} : { ordinal: config.Floor }),
          variant: 'floor',
          challengeObjectives: challengeObjectivesFor(mode, group.GroupID, config, tierce),
          battles: await buildSlots(mode, challengeSlotSources(mode, config, tierce), {
            groupId: group.GroupID,
            configId: config.ID
          }),
          ...(baseMechanic ? { baseMechanic } : {})
        });
      }
      const schedule = resolveEndgameSchedule(mode, group, scheduleSources, diagnostics);
      groups.push({
        mode,
        groupId: group.GroupID,
        nameSource: neutralTextSource(group.GroupName),
        ...(schedule ? { schedule: { begin: schedule.begin, end: schedule.end } } : {}),
        encounters,
        ...(groupBaseMechanic ? { groupBaseMechanic } : {}),
        battleWillMechanics,
        cacophony
      });
    }
    datasets.pf = { schemaVersion: ENDGAME_SCHEMA_VERSION, mode, groups };
  }

  {
    const mode = 'as' as const;
    const scheduleSources: EndgameScheduleSource[] = [
      {
        kind: 'challenge-boss',
        schedules: buildUniqueIndex(tables.schedules.as, (row) => row.ID, 'as schedule')
      }
    ];
    const configsByGroup = sortedConfigsByGroup(mode);
    const tierces = buildUniqueIndex(tables.tierces.as, (row) => row.PHFMCACHFIJ, 'as tierce');
    const groups: ApocalypticShadowGroup[] = [];
    for (const group of [...tables.groups.as].sort((a, b) => a.GroupID - b.GroupID)) {
      const configRows = sortedConfigs(configsByGroup, group.GroupID);
      const tierce = tierceFor(mode, group, tierces, configRows);
      const extra =
        bossGroupExtras.get(String(group.GroupID)) ??
        diagnostics.fail('missing-as-group-extra', 'AS group 缺少 ChallengeBossGroupExtra', {
          mode,
          groupId: group.GroupID
        });
      const axiomSets: ApocalypticShadowAxiomSet[] = [];
      for (const slot of [1, 2, 3] as const) {
        const ids = extra[`BuffList${slot}`];
        const isExpected = slot < 3 || !!tierce;
        if (!isExpected) {
          if (ids?.length)
            diagnostics.warn('orphan-as-tierce-axioms', '没有 Tierce 的 AS group 包含 BuffList3', {
              mode,
              groupId: group.GroupID,
              optionCount: ids.length
            });
          continue;
        }
        const optionIds = stableOptionIds(
          ids ?? [],
          mode,
          group.GroupID,
          'ChallengeBossGroupExtra',
          group.GroupID,
          `BuffList${slot}`
        );
        if (!optionIds.length)
          diagnostics.fail('missing-as-axiom-options', 'AS boss slot 缺少终焉公理 options', {
            mode,
            groupId: group.GroupID,
            slot
          });
        axiomSets.push({
          key: `as:${group.GroupID}:BuffList${slot}`,
          slot,
          selectCount: 1,
          options: optionIds.map(({ id, sourceIndex }, order) => ({
            order: order + 1,
            buff: mazeBuffResolver.resolve(id, {
              requireDisplay: true,
              context: {
                mode,
                groupId: group.GroupID,
                table: 'ChallengeBossGroupExtra',
                field: `BuffList${slot}`,
                arrayIndex: sourceIndex
              }
            }),
            provenance: provenance(
              'ChallengeBossGroupExtra',
              group.GroupID,
              `BuffList${slot}`,
              sourceIndex
            )
          })),
          provenance: provenance('ChallengeBossGroupExtra', group.GroupID, `BuffList${slot}`)
        });
      }
      modifierRelations.as.axiomSets += axiomSets.length;
      modifierRelations.as.axiomOptions += axiomSets.reduce(
        (total, set) => total + set.options.length,
        0
      );
      const encounters: ApocalypticShadowEncounter[] = [];
      for (const config of configRows) {
        const encounterMazeBuffId =
          config.MazeBuffID ??
          diagnostics.fail('missing-as-aftertaste', 'AS encounter 缺少 MazeBuffID', {
            mode,
            groupId: group.GroupID,
            configId: config.ID
          });
        if (group.MazeBuffID && group.MazeBuffID !== encounterMazeBuffId)
          diagnostics.warn(
            'as-group-encounter-maze-buff-mismatch',
            'AS group MazeBuff 不覆盖 encounter actual value',
            {
              mode,
              groupId: group.GroupID,
              configId: config.ID,
              groupMazeBuffId: group.MazeBuffID,
              encounterMazeBuffId
            }
          );
        const battles = await buildSlots(mode, challengeSlotSources(mode, config, tierce), {
          groupId: group.GroupID,
          configId: config.ID
        });
        const stageBindings = battles.flatMap((battle) =>
          battle.stages.flatMap((builtStage) => {
            const rawStage = stages.get(String(builtStage.stageId))!;
            const bindings = (rawStage.StageConfigData ?? [])
              .map((entry, arrayIndex) => ({ entry, arrayIndex }))
              .filter(({ entry }) => entry.BFLIFKBEOPJ === '_BindingMazeBuff');
            if (!bindings.length) {
              modifierRelations.as.stageBindingMismatches += 1;
              diagnostics.warn(
                'missing-as-stage-maze-buff-binding',
                'AS stage 缺少 _BindingMazeBuff',
                {
                  mode,
                  groupId: group.GroupID,
                  configId: config.ID,
                  stageId: builtStage.stageId,
                  slot: battle.slot
                }
              );
            }
            return bindings.map(({ entry, arrayIndex }) => {
              const mazeBuffId = integer(
                entry.MNDFOPKBHKP,
                `StageConfig ${builtStage.stageId}._BindingMazeBuff`
              );
              if (mazeBuffId !== encounterMazeBuffId) {
                modifierRelations.as.stageBindingMismatches += 1;
                diagnostics.warn(
                  'as-stage-maze-buff-mismatch',
                  'AS stage binding 与 encounter MazeBuffID 不一致',
                  {
                    mode,
                    groupId: group.GroupID,
                    configId: config.ID,
                    stageId: builtStage.stageId,
                    slot: battle.slot,
                    stageMazeBuffId: mazeBuffId,
                    encounterMazeBuffId
                  }
                );
              }
              return {
                slot: battle.slot,
                eventId: builtStage.eventId,
                stageId: builtStage.stageId,
                mazeBuffId,
                provenance: provenance(
                  'StageConfig',
                  builtStage.stageId,
                  'StageConfigData._BindingMazeBuff',
                  arrayIndex
                )
              };
            });
          })
        );
        const aftertaste: ApocalypticShadowAftertaste = {
          buff: mazeBuffResolver.resolve(encounterMazeBuffId, {
            requireDisplay: true,
            context: {
              mode,
              groupId: group.GroupID,
              configId: config.ID,
              table: 'ChallengeBossMazeConfig',
              field: 'MazeBuffID'
            }
          }),
          provenance: provenance('ChallengeBossMazeConfig', config.ID, 'MazeBuffID'),
          ...(group.MazeBuffID
            ? {
                groupReference: {
                  mazeBuffId: group.MazeBuffID,
                  provenance: provenance('ChallengeBossGroupConfig', group.GroupID, 'MazeBuffID')
                }
              }
            : {}),
          stageBindings
        };
        modifierRelations.as.aftertastes += 1;
        const bossGuides = asBossGuideResolver.resolveEncounter({
          groupId: group.GroupID,
          configId: config.ID,
          difficulty: config.Floor,
          battles
        });
        encounters.push({
          id: String(config.ID),
          configId: config.ID,
          nameSource: neutralTextSource(config.Name),
          ...(config.Floor === undefined ? {} : { ordinal: config.Floor }),
          variant: 'floor',
          challengeObjectives: challengeObjectivesFor(mode, group.GroupID, config, tierce),
          battles,
          aftertaste,
          bossGuides
        });
      }
      const schedule = resolveEndgameSchedule(mode, group, scheduleSources, diagnostics);
      groups.push({
        mode,
        groupId: group.GroupID,
        nameSource: neutralTextSource(group.GroupName),
        ...(schedule ? { schedule: { begin: schedule.begin, end: schedule.end } } : {}),
        encounters,
        axiomSets
      });
    }
    datasets.as = { schemaVersion: ENDGAME_SCHEMA_VERSION, mode, groups };
  }

  const peakConfigs = buildUniqueIndex(
    tables.peakConfigs,
    (row) => row.ID,
    'ChallengePeakConfig.ID'
  );
  const peakBosses = buildUniqueIndex(
    tables.peakBosses,
    (row) => row.ID,
    'ChallengePeakBossConfig.ID'
  );
  const knightClear = objectives.knightClear(tables.peakConstants);
  const aaGroups: AnomalyArbitrationGroup[] = [];
  const resolveAaTraits = (
    ids: readonly number[],
    groupId: number,
    ownerId: number,
    table: 'ChallengePeakConfig' | 'ChallengePeakBossConfig',
    field: 'TagList' | 'HardTagList'
  ): AnomalyArbitrationTrait[] =>
    ids.map((id, arrayIndex) => ({
      buff: mazeBuffResolver.resolve(id, {
        requireDisplay: true,
        context: { mode: 'aa', groupId, configId: ownerId, table, field, arrayIndex }
      }),
      provenance: provenance(table, ownerId, field, arrayIndex)
    }));
  const auditAaBattleEvents = (
    battles: EndgameBattleSlot[],
    groupId: number,
    configId: number,
    variant: string
  ): void => {
    for (const builtStage of battles.flatMap((battle) => battle.stages)) {
      const rawStage = stages.get(String(builtStage.stageId))!;
      const references = (rawStage.StageConfigData ?? [])
        .map((entry, arrayIndex) => ({ entry, arrayIndex }))
        .filter(({ entry }) => entry.BFLIFKBEOPJ === '_CreateBattleEvent');
      for (const { entry, arrayIndex } of references) {
        const battleEventId = integer(
          entry.MNDFOPKBHKP,
          `StageConfig ${builtStage.stageId}._CreateBattleEvent`
        );
        modifierRelations.aa.battleEventReferences += 1;
        if (!battleEvents.has(String(battleEventId)))
          diagnostics.fail(
            'unresolved-aa-battle-event',
            'AA stage 引用的 BattleEventConfig 不存在',
            {
              mode: 'aa',
              groupId,
              configId,
              variant,
              stageId: builtStage.stageId,
              battleEventId,
              arrayIndex
            }
          );
      }
    }
  };
  for (const group of [...tables.peakGroups].sort((a, b) => a.ID - b.ID)) {
    const encounters: AnomalyArbitrationEncounter[] = [];
    for (const [index, configId] of (group.PreLevelIDList ?? []).entries()) {
      const config =
        peakConfigs.get(String(configId)) ??
        diagnostics.fail('missing-peak-level', '找不到 AA preliminary 配置', {
          mode: 'aa',
          groupId: group.ID,
          configId
        });
      const battles = await buildSlots('aa', [peakSlotSource(config, config.EventIDList)], {
        groupId: group.ID,
        configId,
        variant: 'preliminary'
      });
      auditAaBattleEvents(battles, group.ID, configId, 'preliminary');
      const traits = resolveAaTraits(
        config.TagList ?? [],
        group.ID,
        configId,
        'ChallengePeakConfig',
        'TagList'
      );
      modifierRelations.aa.traits += traits.length;
      encounters.push({
        id: `${configId}:preliminary`,
        configId,
        nameSource: neutralTextSource(config.Title),
        ordinal: index + 1,
        variant: 'preliminary',
        challengeObjectives: {
          main:
            objectives.arbitration(config.NormalTargetList, 'NormalTargetList', {
              mode: 'aa',
              groupId: group.ID,
              configId,
              variant: 'preliminary'
            })?.main ?? [],
          clear: knightClear
        },
        battles,
        traits
      });
    }
    const bossConfig =
      peakConfigs.get(String(group.BossLevelID)) ??
      diagnostics.fail('missing-peak-boss', '找不到 AA boss normal 配置', {
        mode: 'aa',
        groupId: group.ID,
        configId: group.BossLevelID
      });
    const hard =
      peakBosses.get(String(group.BossLevelID)) ??
      diagnostics.fail('missing-peak-hard-boss', '找不到 AA boss hard 配置', {
        mode: 'aa',
        groupId: group.ID,
        configId: group.BossLevelID
      });
    const quadrantOptionIds = stableOptionIds(
      hard.BuffList ?? [],
      'aa',
      group.ID,
      'ChallengePeakBossConfig',
      group.BossLevelID,
      'BuffList'
    );
    if (!quadrantOptionIds.length)
      diagnostics.fail('missing-aa-judgment-quadrant', 'AA boss config 缺少裁决象限 options', {
        mode: 'aa',
        groupId: group.ID,
        configId: group.BossLevelID
      });
    const judgmentQuadrant: AnomalyArbitrationJudgmentQuadrant = {
      key: `aa:${group.BossLevelID}:BuffList`,
      bossConfigId: group.BossLevelID,
      selectCount: 1,
      options: quadrantOptionIds.map(({ id, sourceIndex }, order) => ({
        order: order + 1,
        buff: mazeBuffResolver.resolve(id, {
          requireDisplay: true,
          context: {
            mode: 'aa',
            groupId: group.ID,
            configId: group.BossLevelID,
            table: 'ChallengePeakBossConfig',
            field: 'BuffList',
            arrayIndex: sourceIndex
          }
        }),
        provenance: provenance(
          'ChallengePeakBossConfig',
          group.BossLevelID,
          'BuffList',
          sourceIndex
        )
      })),
      provenance: provenance('ChallengePeakBossConfig', group.BossLevelID, 'BuffList')
    };
    modifierRelations.aa.judgmentQuadrants += 1;
    modifierRelations.aa.quadrantOptions += judgmentQuadrant.options.length;
    const normalBattles = await buildSlots(
      'aa',
      [peakSlotSource(bossConfig, bossConfig.EventIDList)],
      {
        groupId: group.ID,
        configId: group.BossLevelID,
        variant: 'boss-normal'
      }
    );
    auditAaBattleEvents(normalBattles, group.ID, group.BossLevelID, 'boss-normal');
    const normalTraits = resolveAaTraits(
      bossConfig.TagList ?? [],
      group.ID,
      group.BossLevelID,
      'ChallengePeakConfig',
      'TagList'
    );
    modifierRelations.aa.traits += normalTraits.length;
    encounters.push({
      id: `${group.BossLevelID}:normal`,
      configId: group.BossLevelID,
      nameSource: neutralTextSource(bossConfig.Title),
      variant: 'boss-normal',
      challengeObjectives: objectives.arbitration(bossConfig.NormalTargetList, 'NormalTargetList', {
        mode: 'aa',
        groupId: group.ID,
        configId: group.BossLevelID,
        variant: 'boss-normal'
      }),
      battles: normalBattles,
      traits: normalTraits,
      judgmentQuadrantKey: judgmentQuadrant.key
    });
    const hardBattles = await buildSlots('aa', [peakSlotSource(bossConfig, hard.HardEventIDList)], {
      groupId: group.ID,
      configId: group.BossLevelID,
      variant: 'boss-hard'
    });
    auditAaBattleEvents(hardBattles, group.ID, group.BossLevelID, 'boss-hard');
    const hardTraits = resolveAaTraits(
      hard.HardTagList ?? [],
      group.ID,
      group.BossLevelID,
      'ChallengePeakBossConfig',
      'HardTagList'
    );
    modifierRelations.aa.traits += hardTraits.length;
    if (hard.ColorMedalTarget !== undefined)
      reportObjective(
        'unverified-aa-color-medal-target',
        'AA color reward threshold has no verified unit or completion formula',
        {
          mode: 'aa',
          groupId: group.ID,
          configId: hard.ID,
          variant: 'boss-hard',
          table: 'ChallengePeakBossConfig',
          field: 'ColorMedalTarget',
          value: String(hard.ColorMedalTarget)
        }
      );
    encounters.push({
      id: `${group.BossLevelID}:hard`,
      configId: group.BossLevelID,
      nameSource: neutralTextSource(hard.HardTitle),
      variant: 'boss-hard',
      challengeObjectives: objectives.arbitration(hard.HardTarget, 'HardTarget', {
        mode: 'aa',
        groupId: group.ID,
        configId: group.BossLevelID,
        variant: 'boss-hard'
      }),
      battles: hardBattles,
      traits: hardTraits,
      judgmentQuadrantKey: judgmentQuadrant.key
    });
    aaGroups.push({
      mode: 'aa',
      groupId: group.ID,
      nameSource: neutralTextSource(group.Title),
      encounters,
      judgmentQuadrant
    });
  }
  datasets.aa = { schemaVersion: ENDGAME_SCHEMA_VERSION, mode: 'aa', groups: aaGroups };

  const summary = Object.fromEntries(
    MODES.map((mode) => {
      const groups = datasets[mode].groups;
      const encounters = groups.flatMap((group) => group.encounters);
      const battleSlots = encounters.flatMap((encounter) => encounter.battles);
      const stages = battleSlots.flatMap((battle) => battle.stages);
      const occurrences = stages.flatMap((stage) =>
        stage.waveModel.kind === 'fixed'
          ? stage.waveModel.waves.flatMap((wave) => wave.enemies)
          : stage.waveModel.waves.flatMap((wave) =>
              wave.monsterGroups.flatMap((group) => group.orderedEnemies)
            )
      );
      return [
        mode,
        {
          groups: groups.length,
          encounters: encounters.length,
          battleSlots: battleSlots.length,
          stages: stages.length,
          occurrences: occurrences.length
        }
      ];
    })
  ) as EndgameManifestSummary['modes'];

  const stanceConversion: EndgameAudit['stanceConversion'] = {
    totalOccurrences: 0,
    resolvedInternal: 0,
    missingInternal: 0,
    resolvedDisplay: 0,
    nonDivisibleByThree: 0,
    conversionUnavailable: 0,
    multiBarOccurrences: 0,
    nonPositiveDisplay: 0,
    samples: []
  };
  const zero = parseDecimal('0');
  for (const mode of MODES) {
    const occurrences = datasets[mode].groups
      .flatMap((group) => group.encounters)
      .flatMap((encounter) => encounter.battles)
      .flatMap((battle) => battle.stages)
      .flatMap((stage) =>
        stage.waveModel.kind === 'fixed'
          ? stage.waveModel.waves.flatMap((wave) => wave.enemies)
          : stage.waveModel.waves.flatMap((wave) =>
              wave.monsterGroups.flatMap((group) => group.orderedEnemies)
            )
      );
    for (const occurrence of occurrences) {
      stanceConversion.totalOccurrences += 1;
      if ((occurrence.toughness.barCount ?? 1) > 1) stanceConversion.multiBarOccurrences += 1;
      const internal = occurrence.toughness.internalStance;
      if (internal.status === 'unavailable') {
        stanceConversion.missingInternal += 1;
        continue;
      }
      stanceConversion.resolvedInternal += 1;
      const display = occurrence.toughness.display;
      if (display.status === 'unavailable') {
        stanceConversion.nonDivisibleByThree += 1;
        stanceConversion.conversionUnavailable += 1;
        if (stanceConversion.samples.length < MAX_SAMPLES)
          stanceConversion.samples.push({
            mode,
            monsterId: occurrence.monsterId,
            monsterTemplateId: occurrence.monsterTemplateId,
            ...(occurrence.name ? { name: occurrence.name } : {}),
            resolvedInternal: internal.resolvedInternal,
            reason: display.reason
          });
        continue;
      }
      stanceConversion.resolvedDisplay += 1;
      if (!isWholeDecimal(display.perBar)) {
        stanceConversion.nonDivisibleByThree += 1;
        if (stanceConversion.samples.length < MAX_SAMPLES)
          stanceConversion.samples.push({
            mode,
            monsterId: occurrence.monsterId,
            monsterTemplateId: occurrence.monsterTemplateId,
            ...(occurrence.name ? { name: occurrence.name } : {}),
            resolvedInternal: internal.resolvedInternal,
            displayedPerBar: display.perBar,
            reason: 'displayed-toughness-is-not-an-integer'
          });
      }
      if (compareDecimals(display.perBar, zero) <= 0) {
        stanceConversion.nonPositiveDisplay += 1;
        if (stanceConversion.samples.length < MAX_SAMPLES)
          stanceConversion.samples.push({
            mode,
            monsterId: occurrence.monsterId,
            monsterTemplateId: occurrence.monsterTemplateId,
            ...(occurrence.name ? { name: occurrence.name } : {}),
            resolvedInternal: internal.resolvedInternal,
            displayedPerBar: display.perBar,
            reason: 'displayed-toughness-is-not-positive'
          });
      }
      if (
        stanceConversion.minDisplayed === undefined ||
        compareDecimals(display.perBar, stanceConversion.minDisplayed) < 0
      )
        stanceConversion.minDisplayed = display.perBar;
      if (
        stanceConversion.maxDisplayed === undefined ||
        compareDecimals(display.perBar, stanceConversion.maxDisplayed) > 0
      )
        stanceConversion.maxDisplayed = display.perBar;
    }
  }

  const summonDiagnosticRows = [...summonDiagnostics.values()].sort(
    (a, b) =>
      a.mode.localeCompare(b.mode) ||
      a.stageId - b.stageId ||
      a.ownerId - b.ownerId ||
      (a.targetId ?? 0) - (b.targetId ?? 0) ||
      a.code.localeCompare(b.code) ||
      (a.evidence ?? '').localeCompare(b.evidence ?? '')
  );
  const byMode = {
    moc: summarizeSummons(datasets.moc, summonDiagnosticRows, summonRelationEvidence),
    aa: summarizeSummons(datasets.aa, summonDiagnosticRows, summonRelationEvidence),
    as: summarizeSummons(datasets.as, summonDiagnosticRows, summonRelationEvidence),
    pf: summarizeSummons(datasets.pf, summonDiagnosticRows, summonRelationEvidence)
  };
  const totals = Object.values(byMode);
  const summons = {
    byMode,
    configured: totals.reduce((sum, mode) => sum + mode.configured, 0),
    shared: totals.reduce((sum, mode) => sum + mode.shared, 0),
    unresolved: totals.reduce((sum, mode) => sum + mode.unresolved, 0),
    diagnostics: summonDiagnosticRows,
    relationEvidence: summonRelationEvidence.sort(
      (a, b) => a.occurrenceId.localeCompare(b.occurrenceId) || a.targetId - b.targetId
    ),
    stageBattleEvents: [...stageBattleEvents.values()].sort(
      (a, b) =>
        a.mode.localeCompare(b.mode) || a.stageId - b.stageId || a.battleEventId - b.battleEventId
    )
  };

  return {
    datasets,
    audit: {
      coreErrors: { count: 0, samples: [] },
      warnings: { count: diagnostics.warningCount, samples: diagnostics.warnings },
      challengeObjectives: objectiveDiagnostics,
      inferredMonsterEliteFallbacks: diagnostics.inferredMonsterEliteFallbacks,
      mechanics: {
        characterConfigsMissing: diagnostics.characterConfigsMissing,
        abilityConfigsMissing: diagnostics.abilityConfigsMissing
      },
      stanceConversion,
      summons,
      mazeBuffs: mazeBuffResolver.getAudit(),
      asBossGuides: asBossGuideResolver.getAudit(),
      modifierRelations,
      summary: { modes: summary }
    }
  };
}
