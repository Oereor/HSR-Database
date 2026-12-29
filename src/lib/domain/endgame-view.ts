import { enemyDetailHref } from './enemy-view.js';
import { formatExactDecimal } from './decimal.js';
import type { ElementType } from './elements.js';
import type {
  DecimalString,
  EndgameChallengeObjectives,
  EndgameEncounter,
  EndgameEncounterVariant,
  EndgameGroup,
  EndgameMode,
  EndgameObjective,
  EndgameStage,
  EnemyMechanics,
  EnemyOccurrence,
  EnemyHpPhase,
  SummonedEnemyOccurrence,
  ResolvedMazeBuff
} from './endgame';
import type { ExtraEffect } from './types';
export { formatExactDecimal } from './decimal.js';

export const ENDGAME_MODES = ['moc', 'pf', 'as', 'aa'] as const satisfies readonly EndgameMode[];

export type EndgameModeIconKey =
  'AbyssThemeTabIcon' | 'ChallengeStory' | 'ChallengeBoss' | 'StopFightingIcon';

export interface EndgameModeMetadata {
  accent: `var(--endgame-${EndgameMode})`;
  iconKey: EndgameModeIconKey;
}

export const ENDGAME_MODE_META: Record<EndgameMode, EndgameModeMetadata> = {
  moc: {
    accent: 'var(--endgame-moc)',
    iconKey: 'AbyssThemeTabIcon'
  },
  pf: {
    accent: 'var(--endgame-pf)',
    iconKey: 'ChallengeStory'
  },
  as: {
    accent: 'var(--endgame-as)',
    iconKey: 'ChallengeBoss'
  },
  aa: {
    accent: 'var(--endgame-aa)',
    iconKey: 'StopFightingIcon'
  }
};

export type EndgamePeriodStatus = 'current' | 'upcoming' | 'historical' | 'unknown';

export interface EndgamePeriodMetadata {
  groupId: number;
  name: string;
  dateLabel: string;
  schedule?: EndgameGroup['schedule'];
  encounterCount: number;
}

export interface EndgamePeriodView extends EndgamePeriodMetadata {
  status: EndgamePeriodStatus;
}

export type EndgamePeriodGroups = Record<EndgamePeriodStatus, EndgamePeriodView[]>;

export function groupEndgamePeriods(periods: EndgamePeriodView[]): EndgamePeriodGroups {
  const groups: EndgamePeriodGroups = {
    current: [],
    upcoming: [],
    historical: [],
    unknown: []
  };
  for (const period of periods) groups[period.status].push(period);
  return groups;
}

interface EndgameModePeriods {
  mode: EndgameMode;
  periods: EndgamePeriodView[];
  recommendedGroupId?: number;
}

export interface EndgameModeView extends EndgameModePeriods {
  label: string;
  description: string;
}

export interface EndgameWeaknessView {
  element: string;
  name: string;
}

export interface EndgameEnemyReference {
  name?: string;
  rank?: string;
  weaknesses: EndgameWeaknessView[];
  portraitUrl?: string;
  exists: boolean;
}

export interface EndgameEnemyDetailSource {
  template: { rank: string };
  monsters: Array<{
    monsterId: string;
    name: string;
    weaknesses: EndgameWeaknessView[];
  }>;
}

export function endgameEnemyReferenceKey(monsterId: number, monsterTemplateId: number): string {
  return `${monsterTemplateId}:${monsterId}`;
}

export function resolveEndgameEnemyReference(
  detail: EndgameEnemyDetailSource,
  monsterId: number
): EndgameEnemyReference {
  const monster = detail.monsters.find((candidate) => candidate.monsterId === String(monsterId));
  if (!monster) throw new Error(`敌方百科缺少 Endgame 引用的具体 MonsterID：${monsterId}`);
  return {
    name: monster.name,
    rank: detail.template.rank,
    weaknesses: monster.weaknesses,
    exists: true
  };
}

export interface EndgameEnemyCardView {
  identity: string;
  voracityLevel?: number;
  monsterId: number;
  monsterTemplateId: number;
  name: string;
  enemyHref?: string;
  rank?: string;
  weaknesses: EndgameWeaknessView[];
  portraitUrl?: string;
  count?: number;
  hp: {
    exactPerBar?: DecimalString;
    roundedPerBar: string;
    phaseCount?: number;
    display?: 'plain' | 'uniform' | 'phases' | 'shared';
    phases?: Array<{ phase: number; exact?: DecimalString; rounded: string }>;
  };
  speed: {
    exact?: DecimalString;
    rounded: string;
  };
  toughness: {
    exactPerBar?: DecimalString;
    roundedPerBar: string;
    barCount?: number;
  };
}

export interface EnemyOccurrenceView extends EndgameEnemyCardView {
  summonTargets?: Array<{ level: number; enemy: EndgameEnemyCardView }>;
}

export interface EndgameEnemyGridItem {
  key: string;
  occurrence: EnemyOccurrenceView;
  level?: number;
}

export interface EndgamePeriodPresentation {
  groupName: (mode: EndgameMode, groupId: number) => string;
}

export interface EndgameViewPresentation extends EndgamePeriodPresentation {
  unknownEnemy: string;
  unavailable: string;
}

export const ENDGAME_MISSING_VALUE = '-';

export const ZH_CN_ENDGAME_VIEW_PRESENTATION: EndgameViewPresentation = {
  unknownEnemy: '未知敌方单位',
  unavailable: ENDGAME_MISSING_VALUE,
  groupName: (mode, groupId) => `${mode} ID ${groupId}`
};

export interface PresentedEndgameOccurrence {
  occurrence: EnemyOccurrence;
  count?: number;
}

export function presentedStageWaves(
  stage: EndgameStage,
  identify = occurrenceIdentity
): PresentedEndgameOccurrence[][] {
  if (stage.waveModel.kind === 'fixed')
    return stage.waveModel.waves.map((wave) =>
      mergeFixedOccurrences(wave.enemies, identify).map(({ occurrence, count }) => ({
        occurrence,
        count
      }))
    );
  return stage.waveModel.waves.map((wave) =>
    uniqueSpawnOccurrences(
      wave.monsterGroups.flatMap((monsterGroup) => monsterGroup.orderedEnemies),
      identify
    ).map((occurrence) => ({ occurrence }))
  );
}

export interface EndgameWaveView {
  key: string;
  label: string;
  enemies: EnemyOccurrenceView[];
}

export interface EndgameStageView {
  key: string;
  index: number;
  level: number;
  waves: EndgameWaveView[];
}

export interface EndgameBattleSlotView {
  slot: number;
  recommendedElements: ElementType[];
  stages: EndgameStageView[];
}

export interface EndgameMechanicView {
  id: number;
  name: string;
  description: string;
}

export interface EndgameOrderedMechanicView extends EndgameMechanicView {
  order: number;
  simpleDescription?: string;
}

export interface EndgameObjectiveView {
  key: string;
  text: string;
}

interface EndgameEncounterViewBase<
  TMode extends EndgameMode,
  TBattle extends EndgameBattleSlotView
> {
  mode: TMode;
  id: string;
  label: string;
  ordinal?: number;
  variant: EndgameEncounterVariant;
  challengeObjectives?: EndgameChallengeObjectives<EndgameObjectiveView>;
  battles: TBattle[];
}

export interface MocEncounterView extends EndgameEncounterViewBase<'moc', EndgameBattleSlotView> {
  memoryTurbulence?: EndgameMechanicView;
}

export interface PureFictionEncounterView extends EndgameEncounterViewBase<
  'pf',
  EndgameBattleSlotView
> {
  baseMechanic?: EndgameMechanicView;
}

export interface ApocalypticShadowAxiomSetView {
  key: string;
  options: EndgameOrderedMechanicView[];
}

export interface ApocalypticShadowSlotGuideView {
  key: string;
  traits: Array<EndgameOrderedMechanicView & { linkedEffects: ExtraEffect[] }>;
}

export interface ApocalypticShadowBattleSlotView extends EndgameBattleSlotView {
  axiomSet?: ApocalypticShadowAxiomSetView;
  bossGuide?: ApocalypticShadowSlotGuideView;
}

export interface ApocalypticShadowEncounterView extends EndgameEncounterViewBase<
  'as',
  ApocalypticShadowBattleSlotView
> {
  aftertaste?: EndgameMechanicView;
}

export interface AnomalyArbitrationEncounterView extends EndgameEncounterViewBase<
  'aa',
  EndgameBattleSlotView
> {
  traits: EndgameMechanicView[];
  judgmentQuadrantKey?: string;
}

export type EndgameEncounterView =
  | MocEncounterView
  | PureFictionEncounterView
  | ApocalypticShadowEncounterView
  | AnomalyArbitrationEncounterView;

export interface PureFictionCacophonyView {
  key: string;
  options: EndgameOrderedMechanicView[];
}

export interface AnomalyArbitrationJudgmentQuadrantView {
  key: string;
  options: EndgameOrderedMechanicView[];
}

interface EndgameGroupViewBase<TMode extends EndgameMode, TEncounter extends EndgameEncounterView> {
  mode: TMode;
  period: EndgamePeriodView;
  periods: EndgamePeriodView[];
  defaultEncounterId?: string;
  encounters: TEncounter[];
}

export interface MocGroupView extends EndgameGroupViewBase<'moc', MocEncounterView> {
  memoryTurbulence?: EndgameMechanicView;
}

export interface PureFictionGroupView extends EndgameGroupViewBase<'pf', PureFictionEncounterView> {
  fixedMechanics: EndgameMechanicView[];
  cacophony?: PureFictionCacophonyView;
}

export type ApocalypticShadowGroupView = EndgameGroupViewBase<'as', ApocalypticShadowEncounterView>;

export interface AnomalyArbitrationGroupView extends EndgameGroupViewBase<
  'aa',
  AnomalyArbitrationEncounterView
> {
  judgmentQuadrant?: AnomalyArbitrationJudgmentQuadrantView;
}

export type EndgameGroupView =
  MocGroupView | PureFictionGroupView | ApocalypticShadowGroupView | AnomalyArbitrationGroupView;

export function isEndgameMode(value: string): value is EndgameMode {
  return ENDGAME_MODES.includes(value as EndgameMode);
}

export function formatRoundedDecimal(value: DecimalString): string {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) throw new Error(`无效的正十进制字符串：${value}`);
  let integer = BigInt(match[1]);
  if ((match[2]?.[0] ?? '0') >= '5') integer += 1n;
  return new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 }).format(integer);
}

export function formatRatioPercentage(value: number | string): string {
  const ratio = Number(value);
  if (!Number.isFinite(ratio)) throw new Error(`无效的比例数值：${value}`);
  return `${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(ratio * 100)}%`;
}

export const formatFullHp = formatRoundedDecimal;

export function formatHpWithPhases(value: DecimalString, phaseCount?: number): string {
  const hp = formatFullHp(value);
  return phaseCount && phaseCount > 1 ? `${hp} × ${phaseCount}` : hp;
}

function mechanicsIdentity(mechanics: EnemyMechanics): string {
  return JSON.stringify([
    mechanics.phaseCount ?? null,
    mechanics.summons,
    mechanics.sharedHp,
    mechanics.restoresHp,
    mechanics.locksHp,
    mechanics.manipulatesHp,
    mechanics.effectiveTotalHpStatus
  ]);
}

export function occurrenceIdentity(occurrence: EnemyOccurrence): string {
  return JSON.stringify([
    occurrence.voracityLevel,
    occurrence.monsterId,
    occurrence.monsterTemplateId,
    occurrence.hp.hpBase,
    occurrence.hp.instanceRatio,
    occurrence.hp.levelRatio,
    occurrence.hp.eliteRatio,
    occurrence.hp.baseEncounterMaxHpPerBar,
    occurrence.hp.phases?.map(({ phase, maxHp }) => [phase, maxHp ?? null]),
    occurrence.hp.final.status,
    occurrence.hp.final.status === 'resolved'
      ? occurrence.hp.final.maxHpPerBar
      : occurrence.hp.final.reason,
    occurrence.hp.eliteGroupId,
    occurrence.hp.eliteGroupTable,
    occurrence.hp.eliteContextSource,
    occurrence.hp.eliteContextConfidence,
    occurrence.speed,
    occurrence.toughness,
    mechanicsIdentity(occurrence.mechanics)
  ]);
}

export function uniqueSpawnOccurrences(
  occurrences: EnemyOccurrence[],
  identify = occurrenceIdentity
): EnemyOccurrence[] {
  const seen = new Set<string>();
  return occurrences.filter((occurrence) => {
    const identity = identify(occurrence);
    if (seen.has(identity)) return false;
    seen.add(identity);
    return true;
  });
}

export function mergeFixedOccurrences(
  occurrences: EnemyOccurrence[],
  identify = occurrenceIdentity
): Array<{ occurrence: EnemyOccurrence; count: number }> {
  const merged = new Map<string, { occurrence: EnemyOccurrence; count: number }>();
  for (const occurrence of occurrences) {
    const identity = identify(occurrence);
    const current = merged.get(identity);
    if (current) current.count += 1;
    else merged.set(identity, { occurrence, count: 1 });
  }
  return [...merged.values()];
}

function buildEnemyCardView(
  occurrence: Pick<
    EnemyOccurrence,
    'name' | 'monsterId' | 'monsterTemplateId' | 'voracityLevel' | 'speed' | 'toughness'
  >,
  identity: string,
  hp: { maxHp?: DecimalString; phases?: EnemyHpPhase[]; phaseCount?: number; shared?: boolean },
  reference: EndgameEnemyReference | undefined,
  presentation: EndgameViewPresentation,
  count?: number
): EndgameEnemyCardView {
  const phases = hp.phases?.map(({ phase, maxHp }) => ({
    phase,
    ...(maxHp !== undefined ? { exact: maxHp } : {}),
    rounded: maxHp !== undefined ? formatFullHp(maxHp) : presentation.unavailable
  }));
  const multiple = phases && phases.length > 1;
  const uniform =
    multiple &&
    phases.every(
      ({ exact }) =>
        exact !== undefined &&
        phases[0].exact !== undefined &&
        formatExactDecimal(exact) === formatExactDecimal(phases[0].exact)
    );
  const phaseView = {
    display: (multiple ? (uniform ? 'uniform' : 'phases') : 'plain') as
      'plain' | 'uniform' | 'phases',
    ...(multiple ? { phases } : {})
  };
  return {
    identity,
    ...(occurrence.voracityLevel !== undefined ? { voracityLevel: occurrence.voracityLevel } : {}),
    monsterId: occurrence.monsterId,
    monsterTemplateId: occurrence.monsterTemplateId,
    name: reference?.name || occurrence.name || presentation.unknownEnemy,
    ...(reference?.exists
      ? { enemyHref: enemyDetailHref(occurrence.monsterTemplateId, occurrence.monsterId) }
      : {}),
    ...(reference?.rank ? { rank: reference.rank } : {}),
    weaknesses: reference?.weaknesses ?? [],
    ...(reference?.portraitUrl ? { portraitUrl: reference.portraitUrl } : {}),
    ...(count && count > 1 ? { count } : {}),
    hp: hp.shared
      ? { display: 'shared', roundedPerBar: presentation.unavailable }
      : hp.maxHp !== undefined
        ? {
            ...phaseView,
            exactPerBar: hp.maxHp,
            roundedPerBar: formatFullHp(hp.maxHp),
            ...(hp.phaseCount ? { phaseCount: hp.phaseCount } : {})
          }
        : { ...phaseView, roundedPerBar: presentation.unavailable },
    speed:
      occurrence.speed.status === 'resolved'
        ? {
            exact: occurrence.speed.configuredValue,
            rounded: formatRoundedDecimal(occurrence.speed.configuredValue)
          }
        : { rounded: presentation.unavailable },
    toughness:
      occurrence.toughness.display.status === 'resolved'
        ? {
            exactPerBar: occurrence.toughness.display.perBar,
            roundedPerBar: formatExactDecimal(occurrence.toughness.display.perBar),
            ...(occurrence.toughness.barCount ? { barCount: occurrence.toughness.barCount } : {})
          }
        : { roundedPerBar: presentation.unavailable }
  };
}

export function buildOccurrenceView(
  occurrence: EnemyOccurrence,
  reference?: EndgameEnemyReference,
  count?: number,
  presentation: EndgameViewPresentation = ZH_CN_ENDGAME_VIEW_PRESENTATION
): EnemyOccurrenceView {
  return buildEnemyCardView(
    occurrence,
    occurrenceIdentity(occurrence),
    {
      maxHp:
        occurrence.hp.final.status === 'resolved' ? occurrence.hp.final.maxHpPerBar : undefined,
      phases: occurrence.hp.phases,
      phaseCount: occurrence.mechanics.phaseCount
    },
    reference,
    presentation,
    count
  );
}

export function buildSummonCard(
  target: SummonedEnemyOccurrence,
  reference?: EndgameEnemyReference,
  presentation: EndgameViewPresentation = ZH_CN_ENDGAME_VIEW_PRESENTATION
) {
  return {
    level: target.context.level,
    enemy: buildEnemyCardView(
      target,
      `${target.monsterTemplateId}:${target.monsterId}`,
      {
        maxHp:
          target.hp.status === 'configured'
            ? target.hp.factors.baseEncounterMaxHpPerBar
            : undefined,
        phases: target.hp.status === 'configured' ? target.hp.phases : undefined,
        shared: target.hp.status === 'shared'
      },
      reference,
      presentation
    )
  };
}

function encounterLabel(mode: EndgameMode, encounter: EndgameEncounter): string {
  if (encounter.name) return encounter.name;
  if (encounter.ordinal)
    return mode === 'as' ? `难度 ${encounter.ordinal}` : `第 ${encounter.ordinal} 关`;
  if (encounter.variant === 'boss-hard') return '王棋·绝境';
  if (encounter.variant === 'boss-normal') return '王棋';
  return `关卡 ${encounter.id}`;
}

export function defaultEncounterId(
  mode: EndgameMode,
  encounters: EndgameEncounter[]
): string | undefined {
  if (!encounters.length) return undefined;
  if (mode === 'aa') {
    return (
      encounters.find((encounter) => encounter.variant === 'boss-normal') ??
      [...encounters]
        .filter((encounter) => encounter.variant === 'preliminary')
        .sort((a, b) => (b.ordinal ?? 0) - (a.ordinal ?? 0))[0] ??
      encounters[0]
    ).id;
  }
  return [...encounters].sort((a, b) => (b.ordinal ?? 0) - (a.ordinal ?? 0))[0].id;
}

export function parseEndgameSchedule(value: string): number {
  return Date.parse(`${value.replace(' ', 'T')}+08:00`);
}

function datePart(value: string): string {
  const [date] = value.split(' ');
  return date.replaceAll('-', '/');
}

export function buildPeriodMetadata(
  group: EndgameGroup,
  presentation: EndgamePeriodPresentation = ZH_CN_ENDGAME_VIEW_PRESENTATION
): EndgamePeriodMetadata {
  return {
    groupId: group.groupId,
    name: group.name || presentation.groupName(group.mode, group.groupId),
    dateLabel: group.schedule
      ? `${datePart(group.schedule.begin)} – ${datePart(group.schedule.end)}`
      : '-',
    ...(group.schedule ? { schedule: { ...group.schedule } } : {}),
    encounterCount: group.encounters.length
  };
}

export function endgamePeriodStatus(
  schedule: EndgameGroup['schedule'],
  now: number
): EndgamePeriodStatus {
  if (!schedule) return 'unknown';
  const begin = parseEndgameSchedule(schedule.begin);
  const end = parseEndgameSchedule(schedule.end);
  return begin <= now && now < end ? 'current' : now < begin ? 'upcoming' : 'historical';
}

export function refreshEndgamePeriod(
  period: EndgamePeriodMetadata,
  now: number
): EndgamePeriodView {
  return { ...period, status: endgamePeriodStatus(period.schedule, now) };
}

export function buildPeriodView(
  group: EndgameGroup,
  now = Date.now(),
  presentation: EndgamePeriodPresentation = ZH_CN_ENDGAME_VIEW_PRESENTATION
): EndgamePeriodView {
  return refreshEndgamePeriod(buildPeriodMetadata(group, presentation), now);
}

export function recommendedGroupId(
  groups: readonly Pick<EndgamePeriodMetadata, 'groupId' | 'schedule'>[],
  now = Date.now()
): number | undefined {
  if (!groups.length) return undefined;
  const scheduled = groups.filter((group) => group.schedule);
  const current = scheduled
    .filter((group) => {
      return endgamePeriodStatus(group.schedule, now) === 'current';
    })
    .sort(
      (a, b) => parseEndgameSchedule(b.schedule!.begin) - parseEndgameSchedule(a.schedule!.begin)
    );
  if (current[0]) return current[0].groupId;
  const started = scheduled
    .filter((group) => parseEndgameSchedule(group.schedule!.begin) <= now)
    .sort(
      (a, b) => parseEndgameSchedule(b.schedule!.begin) - parseEndgameSchedule(a.schedule!.begin)
    );
  if (started[0]) return started[0].groupId;
  const upcoming = [...scheduled].sort(
    (a, b) => parseEndgameSchedule(a.schedule!.begin) - parseEndgameSchedule(b.schedule!.begin)
  )[0];
  if (upcoming) return upcoming.groupId;
  return [...groups].sort((a, b) => b.groupId - a.groupId)[0]?.groupId;
}

export function buildModeView(
  mode: EndgameMode,
  groups: EndgameGroup[],
  presentation: EndgamePeriodPresentation = ZH_CN_ENDGAME_VIEW_PRESENTATION,
  now = Date.now()
): EndgameModePeriods {
  return refreshEndgameMode(
    {
      mode,
      periods: groups.map((group) => buildPeriodView(group, now, presentation))
    },
    now
  );
}

export function refreshEndgameMode<View extends EndgameModePeriods>(view: View, now: number): View {
  const periods = view.periods
    .map((period) => refreshEndgamePeriod(period, now))
    .sort((left, right) => {
      if (left.status === right.status && left.schedule && right.schedule) {
        const byBegin =
          parseEndgameSchedule(left.schedule.begin) - parseEndgameSchedule(right.schedule.begin);
        if (byBegin) return left.status === 'upcoming' ? byBegin : -byBegin;
      }
      return right.groupId - left.groupId;
    });
  return {
    ...view,
    periods,
    recommendedGroupId: recommendedGroupId(periods, now)
  };
}

function buildMechanicView(buff: ResolvedMazeBuff | undefined): EndgameMechanicView | undefined {
  if (!buff?.name?.trim() || !buff.description?.trim()) return undefined;
  return {
    id: buff.id,
    name: buff.name,
    description: buff.description
  };
}

function mechanicIdentity(mechanic: EndgameMechanicView): string {
  return JSON.stringify([mechanic.id, mechanic.name, mechanic.description]);
}

function allMechanicsMatch(
  mechanics: Array<EndgameMechanicView | undefined>
): EndgameMechanicView | undefined {
  if (!mechanics.length || mechanics.some((mechanic) => !mechanic)) return undefined;
  const first = mechanics[0]!;
  const identity = mechanicIdentity(first);
  return mechanics.every((mechanic) => mechanicIdentity(mechanic!) === identity)
    ? first
    : undefined;
}

function uniqueMechanics(mechanics: Array<EndgameMechanicView | undefined>): EndgameMechanicView[] {
  const seen = new Set<string>();
  const unique: EndgameMechanicView[] = [];
  for (const mechanic of mechanics) {
    if (!mechanic) continue;
    const identity = mechanicIdentity(mechanic);
    if (seen.has(identity)) continue;
    seen.add(identity);
    unique.push(mechanic);
  }
  return unique;
}

function buildBattleSlotView(
  battle: EndgameEncounter['battles'][number],
  enemyReferences: ReadonlyMap<string, EndgameEnemyReference>
): EndgameBattleSlotView {
  return {
    slot: battle.slot,
    recommendedElements: battle.recommendedElements,
    stages: battle.stages.map((stage, stageIndex) => ({
      key: `${stage.stageId}-${stageIndex}`,
      index: stageIndex + 1,
      level: stage.level,
      waves: buildWaveViews(stage, enemyReferences)
    }))
  };
}

function buildEncounterViewBase<TMode extends EndgameMode>(
  mode: TMode,
  encounter: EndgameEncounter,
  enemyReferences: ReadonlyMap<string, EndgameEnemyReference>
): EndgameEncounterViewBase<TMode, EndgameBattleSlotView> {
  const challengeObjectives = buildChallengeObjectivesView(encounter.challengeObjectives);
  return {
    mode,
    id: encounter.id,
    label: encounterLabel(mode, encounter),
    ...(encounter.ordinal ? { ordinal: encounter.ordinal } : {}),
    variant: encounter.variant,
    ...(challengeObjectives ? { challengeObjectives } : {}),
    battles: encounter.battles.map((battle) => buildBattleSlotView(battle, enemyReferences))
  };
}

function buildChallengeObjectivesView(
  objectives: EndgameChallengeObjectives | undefined
): EndgameChallengeObjectives<EndgameObjectiveView> | undefined {
  if (!objectives) return;
  const item = ({ table, id, text }: EndgameObjective): EndgameObjectiveView[] =>
    text ? [{ key: `${table}:${id}`, text }] : [];
  const main = objectives.main.flatMap(item);
  const [clear] = objectives.clear ? item(objectives.clear) : [];
  const standard = { main, ...(clear ? { clear } : {}) };
  const starward = objectives.starward;
  if (starward) {
    const stars = starward.stars.flatMap(item);
    const [starwardClear] = starward.clear ? item(starward.clear) : [];
    const [prismatic] = starward.prismatic ? item(starward.prismatic) : [];
    if (stars.length || starwardClear || prismatic)
      return {
        ...standard,
        starward: {
          stars,
          ...(starwardClear ? { clear: starwardClear } : {}),
          ...(prismatic ? { prismatic } : {})
        }
      };
  }
  return main.length || clear ? standard : undefined;
}

function buildGroupViewBase<TMode extends EndgameMode>(
  mode: TMode,
  group: EndgameGroup,
  periods: EndgamePeriodView[],
  presentation: EndgamePeriodPresentation,
  now: number
) {
  return {
    mode,
    period: buildPeriodView(group, now, presentation),
    periods,
    defaultEncounterId: defaultEncounterId(mode, group.encounters)
  };
}

export function buildGroupView(
  group: EndgameGroup,
  periods: EndgamePeriodView[],
  enemyReferences: ReadonlyMap<string, EndgameEnemyReference>,
  presentation: EndgamePeriodPresentation = ZH_CN_ENDGAME_VIEW_PRESENTATION,
  now = Date.now()
): EndgameGroupView {
  if (group.mode === 'moc') {
    const encounterMechanics = group.encounters.map((encounter) =>
      buildMechanicView(encounter.memoryTurbulence?.buff)
    );
    const memoryTurbulence = allMechanicsMatch(encounterMechanics);
    return {
      ...buildGroupViewBase(group.mode, group, periods, presentation, now),
      ...(memoryTurbulence ? { memoryTurbulence } : {}),
      encounters: group.encounters.map((encounter, index) => ({
        ...buildEncounterViewBase(group.mode, encounter, enemyReferences),
        ...(!memoryTurbulence && encounterMechanics[index]
          ? { memoryTurbulence: encounterMechanics[index] }
          : {})
      }))
    };
  }

  if (group.mode === 'pf') {
    const groupBase = buildMechanicView(group.groupBaseMechanic?.display);
    const encounterBases = group.encounters.map((encounter) =>
      buildMechanicView(encounter.baseMechanic?.display)
    );
    const summarizedEncounterBase = allMechanicsMatch(encounterBases);
    const fixedMechanics = uniqueMechanics([
      groupBase,
      summarizedEncounterBase,
      ...group.battleWillMechanics.map((mechanic) => buildMechanicView(mechanic.buff))
    ]);
    const fixedIdentities = new Set(fixedMechanics.map(mechanicIdentity));
    const cacophonyOptions = (group.cacophony?.options ?? []).flatMap((option) => {
      const mechanic = buildMechanicView(option.buff);
      return mechanic
        ? [
            {
              ...mechanic,
              order: option.order,
              ...(option.buff.simpleDescription?.trim()
                ? { simpleDescription: option.buff.simpleDescription }
                : {})
            }
          ]
        : [];
    });
    return {
      ...buildGroupViewBase(group.mode, group, periods, presentation, now),
      fixedMechanics,
      ...(group.cacophony && cacophonyOptions.length
        ? { cacophony: { key: group.cacophony.key, options: cacophonyOptions } }
        : {}),
      encounters: group.encounters.map((encounter, index) => {
        const baseMechanic = encounterBases[index];
        return {
          ...buildEncounterViewBase(group.mode, encounter, enemyReferences),
          ...(baseMechanic && !fixedIdentities.has(mechanicIdentity(baseMechanic))
            ? { baseMechanic }
            : {})
        };
      })
    };
  }

  if (group.mode === 'as') {
    const axiomSets = new Map<number, ApocalypticShadowAxiomSetView>();
    for (const set of group.axiomSets) {
      const options = set.options.flatMap((option) => {
        const mechanic = buildMechanicView(option.buff);
        return mechanic ? [{ ...mechanic, order: option.order }] : [];
      });
      if (options.length) axiomSets.set(set.slot, { key: set.key, options });
    }
    return {
      ...buildGroupViewBase(group.mode, group, periods, presentation, now),
      encounters: group.encounters.map((encounter) => ({
        ...buildEncounterViewBase(group.mode, encounter, enemyReferences),
        ...(buildMechanicView(encounter.aftertaste?.buff)
          ? { aftertaste: buildMechanicView(encounter.aftertaste?.buff) }
          : {}),
        battles: encounter.battles.map((battle) => {
          const battleView = buildBattleSlotView(battle, enemyReferences);
          const guide = encounter.bossGuides.find((candidate) => candidate.slot === battle.slot);
          const traits = (guide?.traits ?? []).flatMap((trait) =>
            trait.name?.trim() && trait.description?.trim()
              ? [
                  {
                    id: trait.tagId,
                    order: trait.order,
                    name: trait.name,
                    description: trait.description,
                    linkedEffects: trait.linkedEffects ?? []
                  }
                ]
              : []
          );
          return {
            ...battleView,
            ...(axiomSets.has(battle.slot) ? { axiomSet: axiomSets.get(battle.slot) } : {}),
            ...(guide && traits.length ? { bossGuide: { key: guide.key, traits } } : {})
          };
        })
      }))
    };
  }

  const quadrantOptions = (group.judgmentQuadrant?.options ?? []).flatMap((option) => {
    const mechanic = buildMechanicView(option.buff);
    return mechanic ? [{ ...mechanic, order: option.order }] : [];
  });
  return {
    ...buildGroupViewBase(group.mode, group, periods, presentation, now),
    ...(group.judgmentQuadrant && quadrantOptions.length
      ? {
          judgmentQuadrant: {
            key: group.judgmentQuadrant.key,
            options: quadrantOptions
          }
        }
      : {}),
    encounters: group.encounters.map((encounter) => ({
      ...buildEncounterViewBase(group.mode, encounter, enemyReferences),
      traits: encounter.traits.flatMap((trait) => {
        const mechanic = buildMechanicView(trait.buff);
        return mechanic ? [mechanic] : [];
      }),
      ...(encounter.judgmentQuadrantKey
        ? { judgmentQuadrantKey: encounter.judgmentQuadrantKey }
        : {})
    }))
  };
}

export function detailOccurrenceIdentity(occurrence: EnemyOccurrence): string {
  const base = occurrenceIdentity(occurrence);
  if (!occurrence.summonTargets?.length) return base;
  return JSON.stringify([
    base,
    occurrence.summonTargets.map((target) => [
      target.monsterId,
      target.monsterTemplateId,
      target.voracityLevel,
      target.hp,
      target.speed,
      target.toughness
    ])
  ]);
}

function buildWaveViews(
  stage: EndgameStage,
  enemyReferences: ReadonlyMap<string, EndgameEnemyReference>
): EndgameWaveView[] {
  const presented = presentedStageWaves(stage, detailOccurrenceIdentity);
  const referenceFor = ({
    monsterId,
    monsterTemplateId
  }: Pick<EnemyOccurrence, 'monsterId' | 'monsterTemplateId'>) =>
    enemyReferences.get(endgameEnemyReferenceKey(monsterId, monsterTemplateId));
  const buildEnemies = (occurrences: PresentedEndgameOccurrence[]) =>
    occurrences.map(({ occurrence, count }) => ({
      ...buildOccurrenceView(occurrence, referenceFor(occurrence), count),
      ...(occurrence.summonTargets?.length
        ? {
            summonTargets: occurrence.summonTargets.map((target) =>
              buildSummonCard(target, referenceFor(target))
            )
          }
        : {})
    }));
  if (stage.waveModel.kind === 'fixed')
    return stage.waveModel.waves.map((wave, waveIndex) => ({
      key: `fixed-${wave.wave}`,
      label: `波次 ${waveIndex + 1}`,
      enemies: buildEnemies(presented[waveIndex])
    }));
  return stage.waveModel.waves.map((wave, waveIndex) => {
    return {
      key: `spawn-${wave.waveId}`,
      label: `波次 ${waveIndex + 1}`,
      enemies: buildEnemies(presented[waveIndex])
    };
  });
}
