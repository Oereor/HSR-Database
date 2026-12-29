import {
  gameLabelElements,
  gameLabelProperties,
  gameLabelRelicSlots,
  gameLabelSkillCategories,
  gameLabelTerms,
  type GameLabels,
  type GameLabelTerm
} from '../../../src/lib/domain/game-labels.js';
import { ENDGAME_MODES } from '../../../src/lib/domain/endgame-view.js';
import { normalizeElementType } from '../../../src/lib/domain/elements.js';
import type { NeutralTextSource } from '../../../src/lib/domain/neutral.js';
import { parseTextHash } from '../../../src/lib/domain/types.js';
import { byId, rows, textSource, type Raw } from '../domain/shared.js';
import type { TextResolver } from '../localization.js';
import { requiredText } from './shared.js';

type ConfigReference = readonly [table: string, keyField: string, id: string, field: string];
type Reference = ConfigReference | string;

const endgameModes = {
  // GuideType Challenge names the parent Forgotten Hall, not Memory of Chaos.
  moc: '7184313513021073771',
  pf: ['GuideChallengeTab', 'GuideType', 'ChallengeStory', 'Name'],
  as: ['GuideChallengeTab', 'GuideType', 'ChallengeBoss', 'Name'],
  aa: ['GuideChallengeTab', 'GuideType', 'ChallengePeak', 'Name']
} as const satisfies Record<keyof GameLabels['endgameModes'], Reference>;

const relicCategories = {
  cavern: '12259203463235463834',
  planar: ['FunctionHud', 'ID', '404', 'Name']
} as const satisfies Record<keyof GameLabels['relicCategories'], Reference>;

// Standalone UI labels without an owning configuration field use pinned TextMap hashes.
const terms = {
  treasuresLightward: '15327033767086329768',
  gritMechanics: ['StatusConfig', 'StatusID', '65999082', 'StatusName'],
  cacophony: '154049898157902677',
  bossTrait: '10198121386399022568',
  finalityAxiom: '10627054308685872738',
  arbitralQuadrant: '1543716119820417382',
  recommendedTypes: '13762152268003403075',
  challengeGoal: '743774220512011392',
  regularMode: '6814450427221515398',
  starwardMode: '16091871508655111423',
  starTarget: '6072498435356920942',
  clearTarget: '2145045060940193456',
  starwardPrismaticGoal: '10325443274282737428',
  characters: ['FunctionHud', 'ID', '4', 'Name'],
  character: ['IntroData', 'ID', '4', 'Title'],
  lightCones: ['FunctionHud', 'ID', '401', 'Name'],
  lightCone: ['IntroData', 'ID', '6', 'Title'],
  relics: ['FunctionHud', 'ID', '403', 'Name'],
  enemyCreatures: ['AtlasConfig', 'ID', '2', 'Name'],
  relicSet: '4770423342923583192',
  traces: ['FunctionHud', 'ID', '402', 'Name'],
  eidolons: ['LoadingDesc', 'ID', '10011', 'TitleTextmapID'],
  bonusAbility: '12800981873636184477',
  statBonus: '4427839141142844908',
  novaflare: ['ActivityPanel', 'PanelID', '50047', 'TabName'],
  superimposition: '939452727946734114',
  mainStat: '6863002848136690663',
  subsidiaryStats: '14257601990370802613',
  setEffect: '15871649771537444068',
  rarity: ['InventorySortType', 'SortType', 'Rarity', 'SortTypeName'],
  path: ['IntroData', 'ID', '29', 'Title'],
  combatTypes: '16889492311273066113',
  faction: '15579336354149725456',
  trailblazeLevel: '599225508442856365',
  equilibriumLevel: ['TutorialGuideGroup', 'GroupID', '4107', 'MessageText'],
  supportCharacter: '8265698881262160025',
  starfaringCompanions: '16451790806741901930',
  achievements: '10656898528103242961',
  baseStats: '10894797932845258361',
  maxHp: '9039071811368033652',
  toughness: ['TutorialGuideGroup', 'GroupID', '2200', 'MessageText'],
  weaknessTypes: '3529912121472121071',
  skillPoints: ['LoadingDesc', 'ID', '10092', 'TitleTextmapID'],
  toughnessReduction: ['TutorialGuideGroup', 'GroupID', '2223', 'MessageText'],
  energyRegeneration: '15871771455626520308',
  abilityCost: '15445620530945263696',
  // Representative level-one skills with SingleAttack, AoEAttack and Blast effects.
  singleTarget: ['AvatarSkillConfig', 'SkillID', '100101', 'SkillTag'],
  aoe: ['AvatarSkillConfig', 'SkillID', '100103', 'SkillTag'],
  blast: ['AvatarSkillConfig', 'SkillID', '100302', 'SkillTag'],
  bleed: ['StatusConfig', 'StatusID', '30020001', 'StatusName'],
  burn: ['StatusConfig', 'StatusID', '30020002', 'StatusName'],
  windShear: ['StatusConfig', 'StatusID', '30020003', 'StatusName'],
  shock: ['StatusConfig', 'StatusID', '30020004', 'StatusName'],
  dominated: ['StatusConfig', 'StatusID', '30020028', 'StatusName'],
  flyingAureus: ['LoadingDesc', 'ID', '10217', 'TitleTextmapID'],
  cyreneOde: ['AvatarStatusConfig', 'StatusID', '100141527', 'StatusName'],
  wishpower: '12935509647123096031'
} as const satisfies Record<GameLabelTerm, Reference>;

// Representative regular level-one SkillTypeDesc records. Entity-specific, unambiguous
// SkillTypeDesc remains authoritative for each projected character card.
const skillCategories = {
  basic: '100101',
  skill: '100102',
  ultimate: '100103',
  talent: '100104',
  technique: '100107',
  'memosprite-skill': '1140201',
  'memosprite-talent': '1140203',
  'elation-skill': '150120',
  assist: '151022',
  'aeonic-authority': '151131',
  'innate-trace': '150129'
} as const satisfies Record<keyof GameLabels['skillCategories'], string>;

const groups = {
  skillCategories: gameLabelSkillCategories,
  relicSlots: gameLabelRelicSlots,
  elements: gameLabelElements,
  properties: gameLabelProperties,
  endgameModes: ENDGAME_MODES,
  relicCategories: ['cavern', 'planar'],
  terms: gameLabelTerms
} as const;

export const gameLabelSourceTables = [
  'RelicBaseType',
  'DamageType',
  'AvatarPropertyConfig',
  'GuideChallengeTab',
  'AtlasConfig',
  'FunctionHud',
  'LoadingDesc',
  'IntroData',
  'ActivityPanel',
  'InventorySortType',
  'TutorialGuideGroup',
  'StatusConfig',
  'AvatarStatusConfig',
  'AvatarSkillConfig',
  'AvatarServantSkillConfig'
] as const;

export function projectGameLabels(
  tables: Record<string, unknown>,
  resolver: TextResolver
): GameLabels {
  const indexes = new Map<string, Map<string, Raw>>();
  function resolve(key: string, ref: Reference): string {
    let source: NeutralTextSource | undefined;
    if (typeof ref === 'string') {
      const hash = parseTextHash(ref);
      if (!hash) throw new Error(`Invalid game label hash for ${key}`);
      source = { kind: 'direct', ref: { kind: 'hash', hash } };
      return requiredText(resolver, source, {
        domain: 'GameLabels',
        entityId: key,
        field: 'TextHash'
      });
    }
    const [table, keyField, id, field] = ref;
    const indexKey = `${table}.${keyField}`;
    let index = indexes.get(indexKey);
    if (!index) {
      const candidates = rows(tables, table);
      index = byId(
        keyField === 'SkillID' ? candidates.filter(({ Level }) => Level === 1) : candidates,
        keyField
      );
      indexes.set(indexKey, index);
    }
    return requiredText(resolver, textSource(index.get(id)?.[field]), {
      domain: table,
      entityId: id,
      field
    });
  }

  function project<K extends string>(keys: readonly K[], label: (key: K) => string) {
    return Object.fromEntries(keys.map((key) => [key, label(key)])) as Record<K, string>;
  }

  const elements = new Map(
    rows(tables, 'DamageType').map((row) => [normalizeElementType(String(row.ID)), row])
  );
  return {
    skillCategories: project(gameLabelSkillCategories, (key) =>
      resolve(key, [
        key.startsWith('memosprite-') ? 'AvatarServantSkillConfig' : 'AvatarSkillConfig',
        'SkillID',
        skillCategories[key],
        'SkillTypeDesc'
      ])
    ),
    relicSlots: project(gameLabelRelicSlots, (key) =>
      resolve(key, ['RelicBaseType', 'Type', key, 'BaseTypeText'])
    ),
    elements: project(gameLabelElements, (key) =>
      requiredText(resolver, textSource(elements.get(key)?.DamageTypeName), {
        domain: 'DamageType',
        entityId: key,
        field: 'DamageTypeName'
      })
    ),
    properties: project(gameLabelProperties, (key) =>
      resolve(key, ['AvatarPropertyConfig', 'PropertyType', key, 'PropertyName'])
    ),
    endgameModes: project(ENDGAME_MODES, (key) => resolve(key, endgameModes[key])),
    relicCategories: project(groups.relicCategories, (key) => resolve(key, relicCategories[key])),
    terms: project(gameLabelTerms, (key) => resolve(key, terms[key]))
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function assertGameLabels(value: unknown, location: string): asserts value is GameLabels {
  if (!isRecord(value) || Object.keys(value).length !== Object.keys(groups).length)
    throw new Error(`${location}: invalid game label groups`);
  for (const [group, keys] of Object.entries(groups)) {
    const labels = value[group];
    if (
      !isRecord(labels) ||
      Object.keys(labels).length !== keys.length ||
      keys.some((key) => typeof labels[key] !== 'string' || !labels[key].trim())
    )
      throw new Error(`${location}: invalid game labels for ${group}`);
  }
}
