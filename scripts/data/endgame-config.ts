import { isElementType, normalizeElementType } from '../../src/lib/domain/elements.js';
import type { EndgameDiagnosticSample } from './endgame.js';
import { readRaw } from './raw.js';

export interface ChallengeSlotConfig {
  ID: number;
  EventIDList1?: number[];
  EventIDList2?: number[];
  DamageType1?: unknown;
  DamageType2?: unknown;
}

export interface TierceRow {
  PHFMCACHFIJ: number;
  DLCKKJFMJOB: number;
  HFIAAGAKFMD?: number[];
  LOJCIDLKPKG?: unknown;
  OGEOMCGNNMP?: unknown;
  GNGENMHNLAH?: unknown;
  LDKPJPCMMAE?: unknown;
  IDBJENCBJHM?: unknown;
}

export interface EndgameSlotSource {
  events: readonly number[] | undefined;
  table: string;
  rowId: number;
  field: string;
  damageTypes: unknown;
}

const challengeTables = {
  moc: ['ChallengeMazeConfig', 'ChallengeMazeTierce'],
  pf: ['ChallengeStoryMazeConfig', 'ChallengeStoryMazeTierce'],
  as: ['ChallengeBossMazeConfig', 'ChallengeBossMazeTierce']
} as const;

export function challengeSlotSources(
  mode: keyof typeof challengeTables,
  config: ChallengeSlotConfig,
  tierce?: TierceRow
): EndgameSlotSource[] {
  const [configTable, tierceTable] = challengeTables[mode];
  const sources: EndgameSlotSource[] = [
    {
      events: config.EventIDList1,
      table: configTable,
      rowId: config.ID,
      field: 'DamageType1',
      damageTypes: config.DamageType1
    },
    {
      events: config.EventIDList2,
      table: configTable,
      rowId: config.ID,
      field: 'DamageType2',
      damageTypes: config.DamageType2
    }
  ];
  if (tierce?.DLCKKJFMJOB === config.ID)
    sources.push({
      events: tierce.HFIAAGAKFMD,
      table: tierceTable,
      rowId: tierce.PHFMCACHFIJ,
      field: 'LOJCIDLKPKG',
      damageTypes: tierce.LOJCIDLKPKG
    });
  return sources;
}

type SlotContext = EndgameDiagnosticSample['context'];

export function resolveEndgameSlots(
  sources: readonly EndgameSlotSource[],
  context: SlotContext,
  diagnostics: { fail(code: string, message: string, context: SlotContext): never }
) {
  return sources.flatMap(({ events, table, rowId, field, damageTypes }, index) => {
    const slot = index + 1;
    if (!events?.length) return [];
    const source = { ...context, slot, table, rowId, field };
    if (damageTypes === undefined)
      return diagnostics.fail('missing-recommended-elements', '节点缺少推荐属性字段', source);
    if (!Array.isArray(damageTypes))
      return diagnostics.fail('invalid-recommended-elements', '节点推荐属性必须是数组', source);
    const recommendedElements = damageTypes.map((value: unknown, arrayIndex) => {
      const element = normalizeElementType(typeof value === 'string' ? value : undefined);
      if (!isElementType(element))
        return diagnostics.fail('unknown-recommended-element', '节点推荐属性包含未知值', {
          ...source,
          arrayIndex,
          value: JSON.stringify(value) ?? String(value)
        });
      return element;
    });
    return [{ slot, events, recommendedElements }];
  });
}

/** Share immutable parsed configuration within one build or validation pass. */
export function createEndgameConfigLoader(root: string) {
  const files = new Map<string, Promise<Record<string, unknown> | undefined>>();
  return (file: string) => {
    let result = files.get(file);
    if (!result) {
      result = readRaw<Record<string, unknown>>(root, file).catch((error) => {
        if (error.cause?.code === 'ENOENT') return undefined;
        throw error;
      });
      files.set(file, result);
    }
    return result;
  };
}
