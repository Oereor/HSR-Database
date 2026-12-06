import type { TextHash } from './types.js';
import type { DecimalString } from './endgame.js';
import type { CharacterDetailIconKey } from './character-detail-icons.js';
import type { ElementType } from './elements.js';

export type NeutralTextSource =
  | {
      kind: 'direct';
      ref: { kind: 'hash'; hash: TextHash } | { kind: 'symbolic'; key: string; hash?: TextHash };
    }
  | {
      kind: 'parameterized';
      ref: { kind: 'hash'; hash: TextHash } | { kind: 'symbolic'; key: string; hash?: TextHash };
      params: readonly DecimalString[];
    };

export interface NeutralStatGrowth {
  base: number;
  perLevel: number;
}

export interface NeutralPromotionStage {
  fromLevel: number;
  toLevel: number;
  hp: NeutralStatGrowth;
  attack: NeutralStatGrowth;
  defence: NeutralStatGrowth;
}

export interface NeutralStatProgression {
  minLevel: number;
  maxLevel: number;
  defaultLevel: number;
  stages: NeutralPromotionStage[];
  fixed?: Record<string, number>;
  iconKeys?: Partial<Record<'hp' | 'attack' | 'defence' | 'speed', CharacterDetailIconKey>>;
}

export type NeutralEnergy = (
  { kind: 'standard'; max: number } | { kind: 'special'; max: number | null }
) & {
  iconCode?: string;
  iconPath?: string;
};

export interface NeutralSkillLevel {
  level: number;
  descriptionSource?: NeutralTextSource;
  params: readonly DecimalString[];
}

export interface NeutralSkillVariant {
  id: string;
  category: string;
  order: number;
  source: 'avatar' | 'memosprite' | 'avatar-global-buff';
  attackType?: string;
  nameSource?: NeutralTextSource;
  typeSource?: NeutralTextSource;
  visibility?: 'visible' | 'hidden';
  iconPath?: string;
  levels: NeutralSkillLevel[];
  combatLevels?: NeutralSkillCombatLevel[];
  progressionId?: string;
  progressionIconPath?: string;
  progressionPointType?: number;
  progressionDefaultUnlock?: boolean;
  extraEffectIds: string[];
}

export interface NeutralSkillCombatLevel {
  level: number;
  effectCode?: string;
  specialResourceSource?: NeutralTextSource;
  bpNeed?: number;
  bpAdd?: number;
  spBase?: number;
  stanceDamageDisplay?: number;
  showStanceList?: readonly DecimalString[];
}

export interface NeutralTrace {
  statBonuses?: Array<{ propertyType: string; value: DecimalString }>;
  id: string;
  type: 'stat' | 'ability';
  propertyType?: string;
  sourcePointType: number;
  prerequisiteIds: string[];
  nameSource?: NeutralTextSource;
  descriptionSource?: NeutralTextSource;
  params: readonly DecimalString[];
  iconPath?: string;
  promotionLimit?: number;
  characterLevelLimit?: number;
  anchorOrder?: number;
  statDescriptionSource?: NeutralTextSource;
  statValues?: readonly DecimalString[];
  extraEffectIds?: string[];
}

export interface NeutralEidolon {
  id: string;
  rank: number;
  nameSource?: NeutralTextSource;
  descriptionSource?: NeutralTextSource;
  params: readonly DecimalString[];
  extraEffectIds: string[];
  iconPath?: string;
}

export interface SeriesSkillCondition {
  type: 'AvatarLevel' | 'AvatarEidolon';
  param: string;
  externalAvatarId: string;
  threshold: number;
}

export interface NeutralSeriesSkill {
  avatarId: string;
  skillId: string;
  states: Array<
    NeutralSkillLevel & {
      condition: SeriesSkillCondition;
      relatedAvatarIds: string[];
    }
  >;
}

export interface NeutralExEidolon extends Omit<NeutralEidolon, 'rank'> {
  entityId: string;
  avatarId: string;
  relatedSkillIds: string[];
}

export type NeutralSpecialEffectRelation =
  | {
      kind: 'series-skill-link';
      skillId: string;
      targetSkillId: string;
      linkedAvatarId: string;
      order: number;
    }
  | {
      kind: 'avatar-skill-link';
      skillId: string;
      linkedAvatarIds: string[];
      simplifiedLinkedAvatarIds: string[];
      order?: number;
    }
  | {
      kind: 'servant-skill-link';
      skillId: string;
      order: number;
      linkedAvatarId: string;
      tarotFigurePath: string;
      tarotIconPath: string;
    };

export interface NeutralExtraEffect {
  id: string;
  nameSource?: NeutralTextSource;
  descriptionSource?: NeutralTextSource;
  params: readonly DecimalString[];
  iconPath?: string;
}

export interface NeutralCharacterProfile {
  energy: NeutralEnergy;
  skills: NeutralSkillVariant[];
  traces: NeutralTrace[];
  eidolons: NeutralEidolon[];
  seriesSkills: NeutralSeriesSkill[];
  exEidolons: NeutralExEidolon[];
  specialEffects: NeutralSpecialEffectRelation[];
}

export interface NeutralEquipmentRecommendation {
  lightConeIds: string[];
  cavernSetIds: string[];
  planarSetIds: string[];
  mainStatOptions: Array<{ slot: string; propertyTypes: string[] }>;
  subStatPropertyTypes: string[];
}

export interface CharacterNamingEvidence {
  avatarName?: NeutralTextSource;
  fullName?: NeutralTextSource;
}

export interface CharacterDomain {
  id: string;
  baseAvatarId?: string;
  gender?: 'female' | 'male';
  pathCode: string;
  elementCode: string;
  rarity: number;
  stats: NeutralStatProgression;
  equipmentRecommendation: NeutralEquipmentRecommendation;
  naming: CharacterNamingEvidence;
  assetKeys: Record<string, string>;
  descriptionSource?: NeutralTextSource;
  pathNameSource?: NeutralTextSource;
  elementNameSource?: NeutralTextSource;
  profiles: { base: NeutralCharacterProfile; enhanced?: NeutralCharacterProfile };
}

export interface LightConeDomain {
  schemaVersion: 3;
  id: string;
  rarity: number;
  pathCode: string;
  nameSource?: NeutralTextSource;
  itemNameSource?: NeutralTextSource;
  descriptionSource?: NeutralTextSource;
  pathNameSource?: NeutralTextSource;
  stats: NeutralStatProgression;
  passive: {
    id: string;
    nameSource?: NeutralTextSource;
    levels: NeutralSkillLevel[];
  };
  storySource?: NeutralTextSource;
  assetKeys: Record<string, string>;
}

export interface NeutralRelicPiece {
  id: string;
  slot: string;
  slotNameSource?: NeutralTextSource;
  nameSource?: NeutralTextSource;
  descriptionSource?: NeutralTextSource;
  loreSource?: NeutralTextSource;
}

export interface NeutralRelicEffect {
  required: 2 | 4;
  descriptionSource?: NeutralTextSource;
  params: readonly DecimalString[];
  propertyCodes: string[];
}

export interface RelicSetDomain {
  schemaVersion: 3;
  id: string;
  category: 'cavern' | 'planar';
  pieces: NeutralRelicPiece[];
  effects: NeutralRelicEffect[];
  requirements: Array<2 | 4>;
  propertyCodes: string[];
  releaseVersion?: string;
  assetKeys: Record<string, string>;
  nameSource?: NeutralTextSource;
  sourceLabelSources: NeutralTextSource[];
}

export interface EnemySkillDomain {
  id: string;
  nameSource?: NeutralTextSource;
  descriptionSource?: NeutralTextSource;
  tagSource?: NeutralTextSource;
  kind: 'skill' | 'talent';
  tagCode: string;
  damageType?: ElementType;
  phases: number[];
  extraEffectIds: string[];
}

export type EnemySkillDamageTarget = import('./types.js').EnemySkillDamageTarget;

export interface EnemySkillDetailDomain {
  hitEnergy?: import('./types.js').EnemySkillHitEnergy;
  energyChanges?: import('./types.js').EnemySkillEnergyChange[];
  damage?: import('./types.js').EnemySkillDamage[];
  applications?: Array<{
    baseChance: DecimalString;
    statusId?: string;
    target?: EnemySkillDamageTarget;
  }>;
  actionShifts?: import('./types.js').EnemySkillActionShift[];
  healing?: import('./types.js').EnemySkillHealing[];
  resources?: import('./types.js').EnemySkillResourceFact[];
  bounce?: import('./types.js').EnemySkillBounceCandidate[];
  statusEffects?: Array<Omit<import('./types.js').EnemyStatusEffect, 'name' | 'conditionName'>>;
}

export interface EnemySkillBindingDomain {
  skillId: string;
  detail?: EnemySkillDetailDomain;
}

export interface EnemySummonDomain {
  monsterId: string;
  monsterTemplateId: string;
}

export interface EnemySpecialResistanceDomain {
  code: string;
  value: DecimalString;
}

export interface EnemyMonsterDomain {
  monsterId: string;
  monsterTemplateId: string;
  nameSource?: NeutralTextSource;
  introductionSource?: NeutralTextSource;
  hardLevelGroup: string;
  eliteGroup: string;
  modifiers: {
    hp: { ratio: DecimalString; value?: DecimalString };
    attack: { ratio: DecimalString; value?: DecimalString };
    defence: { ratio: DecimalString; value?: DecimalString };
    speed: { ratio: DecimalString; value?: DecimalString };
    stance: { ratio: DecimalString; value?: DecimalString };
  };
  stats: import('./types.js').EnemyStatProgression;
  weaknesses: ElementType[];
  resistances: Array<{ element: ElementType; value: number }>;
  specialResistances: EnemySpecialResistanceDomain[];
  summons: EnemySummonDomain[];
  skills: EnemySkillBindingDomain[];
}

export interface EnemyCampDomain {
  id: string;
  sortId: number;
  nameSource: NeutralTextSource;
}

export interface EnemyTemplateDomain {
  monsterTemplateId: string;
  nameSource?: NeutralTextSource;
  rank: string;
  camp: EnemyCampDomain;
  baseStats: import('./types.js').EnemyTemplateBaseStats;
}

export interface EnemyDomain {
  elementNameSources: Partial<Record<ElementType, NeutralTextSource>>;
  template: EnemyTemplateDomain;
  skillDefinitions: Record<string, EnemySkillDomain>;
  monsters: EnemyMonsterDomain[];
  defaultMonsterId: string;
}
