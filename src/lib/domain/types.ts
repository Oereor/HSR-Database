import type { DATA_MANIFEST_SCHEMA_VERSION } from './data-manifest.js';
import type { GameTextRuby } from './game-text.js';
import type { WithTrailblazerText } from './trailblazer.js';

export type EntityKind = 'character' | 'light-cone' | 'relic' | 'enemy';

declare const textHashBrand: unique symbol;

/** A validated decimal TextMap identifier that never passes through JavaScript `number`. */
export type TextHash = string & { readonly [textHashBrand]: 'TextHash' };

export function parseTextHash(value: unknown): TextHash | undefined {
  return typeof value === 'string' && /^\d+$/.test(value) ? (value as TextHash) : undefined;
}

export interface TextReference {
  Hash: TextHash;
}

export interface InlineGameTextIcon {
  spriteName: string;
  id: number;
  width?: number;
  height?: number;
}

export interface DescriptionToken {
  ruby?: GameTextRuby;
  interaction?: { kind: 'series-skill'; skillId: string; level: 1 | 2 };
  semanticReference?: `character-special-effects:${string}`;
  type: 'text' | 'scaling-value' | 'fixed-param' | 'icon' | 'interaction';
  value: string;
  icon?: InlineGameTextIcon;
  color?: string;
  italic?: boolean;
  underline?: boolean;
  unbreak?: boolean;
}

export interface LevelledDescription {
  level: number;
  description: string;
  descriptionTokens: DescriptionToken[];
}

export type SkillCategory =
  | 'basic'
  | 'skill'
  | 'ultimate'
  | 'talent'
  | 'aeonic-authority'
  | 'technique'
  | 'memosprite-skill'
  | 'memosprite-talent'
  | 'elation-skill'
  | 'innate-trace'
  | 'assist';

export type KnownSkillEffect =
  | 'SingleAttack'
  | 'Blast'
  | 'AoEAttack'
  | 'Bounce'
  | 'Enhance'
  | 'Impair'
  | 'Support'
  | 'Defence'
  | 'Restore'
  | 'Summon'
  | 'MazeAttack';

export type SkillStanceDisplayType = 'single' | 'aoe' | 'blast';

export interface SkillStanceDisplay {
  type: SkillStanceDisplayType;
  value: number;
}

export interface ExtraEffect {
  id: string;
  name: string;
  description: string;
  descriptionTokens?: DescriptionToken[];
}

export type SkillExtraEffect = ExtraEffect;

export interface SkillCombatMeta {
  effect?: SemanticTag;
  specialResource?: string;
  battlePointDelta?: number;
  energyGain?: number;
  stanceDisplay?: SkillStanceDisplay[];
  toughnessDamage?: number;
  extraEffects?: SkillExtraEffect[];
}

export interface SemanticTag {
  code: string;
  label: string;
  known: boolean;
}

export interface SkillVariant {
  iconKey?: import('./character-detail-icons.js').CharacterDetailIconKey;
  id: string;
  name: string;
  type?: string;
  order: number;
  source: 'avatar' | 'memosprite' | 'avatar-global-buff';
  progressionId: string | null;
  scalingParamIndexes: number[];
  levels: LevelledDescription[];
  attackType?: string;
  combatMeta: SkillCombatMeta;
}

export interface AvatarSkillSpecialEffectEntry {
  kind: 'avatar-skill-link';
  skill: SkillVariant;
  linkedAvatarIds: string[];
  simplifiedLinkedAvatarIds: string[];
}

export interface ServantSkillSpecialEffectEntry {
  kind: 'servant-skill-link';
  skill: SkillVariant;
  order: number;
  linkedAvatarId: string;
  tarotFigurePath: string;
  tarotIconPath: string;
}

export type CharacterSpecialEffectEntry =
  | AvatarSkillSpecialEffectEntry
  | ServantSkillSpecialEffectEntry
  | {
      kind: 'series-skill-link';
      skill: SkillVariant;
      rootSkillId: string;
      linkedAvatarId: string;
      order: number;
    };

export interface SeriesSkill {
  avatarId: string;
  skillId: string;
  states: Array<{
    level: number;
    condition: import('./neutral.js').SeriesSkillCondition;
    relatedAvatarIds: string[];
  }>;
}

export interface SkillProgression {
  fixedLevel?: number;
  id: string;
  availableLevels: number[];
  defaultLevel: number;
  variantIds: string[];
}

export interface SkillCard {
  externalCondition?: SeriesSkill;
  category: SkillCategory;
  displayLabel: string;
  order: number;
  iconKey?: import('./character-detail-icons.js').CharacterDetailIconKey;
  progressions: SkillProgression[];
  variants: SkillVariant[];
}

export interface SuperimpositionEffect {
  scalingParamIndexes: number[];
  levels: LevelledDescription[];
}

export interface LightConePassiveSkill {
  id: string;
  name: string;
  superimposition: SuperimpositionEffect;
}

export type TraceType = 'stat' | 'ability';

export interface Trace {
  statBonus?: { propertyType: string; value: number; percent: boolean };
  id: string;
  name: string;
  description: string;
  descriptionTokens?: DescriptionToken[];
  type: TraceType;
  iconKey?: import('./character-detail-icons.js').CharacterDetailIconKey;
  propertyType?: string;
  sourcePointType: number;
  prerequisiteIds: string[];
  promotionLimit?: number;
  characterLevelLimit?: number;
  anchorOrder: number;
  extraEffects?: SkillExtraEffect[];
}

export interface StatGrowth {
  base: number;
  perLevel: number;
}

export interface PromotionStage {
  fromLevel: number;
  toLevel: number;
  hp: StatGrowth;
  attack: StatGrowth;
  defence: StatGrowth;
}

export interface BaseStatProgression {
  minLevel: number;
  maxLevel: number;
  defaultLevel: number;
  stages: PromotionStage[];
  iconKeys?: Partial<
    Record<
      'hp' | 'attack' | 'defence' | 'speed',
      import('./character-detail-icons.js').CharacterDetailIconKey
    >
  >;
  fixed?: {
    speed?: number;
    criticalChance?: number;
    criticalDamage?: number;
    aggro?: number;
  };
}

export type CharacterEnergy = (
  { kind: 'standard'; max: number } | { kind: 'special'; max: number | null }
) & {
  iconKey?: import('./character-detail-icons.js').CharacterDetailIconKey;
  resourceName?: string;
};

export interface Eidolon {
  id: string;
  rank: number;
  name: string;
  description: string;
  descriptionTokens?: DescriptionToken[];
  iconKey?: import('./character-detail-icons.js').CharacterDetailIconKey;
  extraEffects?: SkillExtraEffect[];
}

export interface ExEidolon extends Omit<Eidolon, 'rank'> {
  kind: 'ex-rank';
  entityId: string;
  avatarId: string;
  badgeLabel: string;
  relatedSkillIds: string[];
}

export interface CharacterProfile {
  energy: CharacterEnergy;
  skillCards: SkillCard[];
  specialEffects: CharacterSpecialEffectEntry[];
  traces: Trace[];
  eidolons: Eidolon[];
  seriesSkills: SeriesSkill[];
  exEidolons: ExEidolon[];
}

export type RelicSlot = 'HEAD' | 'HAND' | 'BODY' | 'FOOT' | 'NECK' | 'OBJECT';
export type RelicSetCategory = 'cavern' | 'planar';
export type RelicEffectRequirement = 2 | 4;

export interface RelicProperty {
  propertyType: string;
  name: string;
  iconKey?: string;
  allowedMainSlots: RelicSlot[];
  canBeSubStat: boolean;
}

export interface RelicMainStatRecommendation {
  slot: Extract<RelicSlot, 'BODY' | 'FOOT' | 'NECK' | 'OBJECT'>;
  propertyTypes: string[];
}

export interface AvatarEquipmentRecommendation {
  avatarId: string;
  lightConeIds: string[];
  cavernSetIds: string[];
  planarSetIds: string[];
  mainStatOptions: RelicMainStatRecommendation[];
  subStatPropertyTypes: string[];
}

export interface ElementLabel {
  element: string;
  name: string;
}

export interface CatalogEntry extends WithTrailblazerText {
  /** Localized base display name supplied for character catalogs. */
  baseName?: string;
  /** Localized official terms for directory search. */
  searchAliases?: string[];
  id: string;
  name: string;
  description?: string;
  rarity?: number;
  path?: string;
  pathName?: string;
  element?: string;
  elementName?: string;
  version?: string;
  type?: string;
  typeName?: string;
}

export interface EnemyCamp {
  id: string;
  sortId: number;
  name: string;
}

export interface EnemyCatalogEntry extends CatalogEntry {
  type: string;
  camp: EnemyCamp;
  representative: { monsterId: string; weaknesses: ElementLabel[] };
  variants: EnemyVariantIdentity[];
}

export interface EnemyVariantIdentity {
  monsterId: string;
  name: string;
}

export interface Character extends CatalogEntry {
  kind: 'character';
  gender?: import('./trailblazer.js').TrailblazerGender;
  /** Localized AvatarFullName, falling back to the display name. */
  fullName?: string;
  profiles: {
    base: CharacterProfile;
    enhanced?: CharacterProfile;
  };
  baseStats: BaseStatProgression;
  equipmentRecommendation: AvatarEquipmentRecommendation;
}

export interface LightCone extends CatalogEntry {
  signatureCharacter?: { id: string; name: string };
  kind: 'light-cone';
  story?: string;
  passive: LightConePassiveSkill;
  baseStats: BaseStatProgression;
}

export interface RelicCatalogEntry extends CatalogEntry {
  category: RelicSetCategory;
  effectRequirements: RelicEffectRequirement[];
}

export interface RelicSet extends RelicCatalogEntry {
  kind: 'relic';
  effects: Array<{
    required: RelicEffectRequirement;
    description: string;
    descriptionTokens: DescriptionToken[];
  }>;
  pieces: Array<{ id: string; slot: RelicSlot; name: string; description: string; lore: string }>;
  sources: string[];
}

export interface Enemy {
  template: MonsterTemplate;
  defaultMonsterId: string;
  monsters: MonsterVariant[];
  statProgressions: EnemyStatProgressionCompact[];
  skillDefinitions: EnemySkill[];
}

export interface EnemyTemplateBaseStats {
  hp: import('./endgame.js').DecimalString;
  attack: import('./endgame.js').DecimalString;
  defence: import('./endgame.js').DecimalString;
  criticalDamage: import('./endgame.js').DecimalString;
  speed?: import('./endgame.js').DecimalString;
  stance?: import('./endgame.js').DecimalString;
  effectResistance?: import('./endgame.js').DecimalString;
  initialDelayRatio?: import('./endgame.js').DecimalString;
}

/** Data owned by MonsterTemplateConfig, independent of a concrete battle record. */
export interface MonsterTemplate {
  monsterTemplateId: string;
  name: string;
  rank: string;
  camp: EnemyCamp;
  baseStats: EnemyTemplateBaseStats;
}

export interface MonsterVariant extends EnemyVariantIdentity {
  introduction?: string;
  statsRef: number;
  weaknesses: ElementLabel[];
  resistances: Array<ElementLabel & { value: number }>;
  specialResistances: EnemySpecialResistance[];
  summons: EnemySummonReference[];
  skills: EnemySkillBinding[];
  skillPhases: EnemySkillPhase[];
}

export type EnemyStatCompactValue = import('./endgame.js').DecimalString | null;

export interface EnemyStatsAtLevel {
  hp: EnemyStatCompactValue;
  attack: EnemyStatCompactValue;
  defence: EnemyStatCompactValue;
  speed: EnemyStatCompactValue;
  toughness: EnemyStatCompactValue;
  effectHit: EnemyStatCompactValue;
  effectResistance: EnemyStatCompactValue;
}

export interface EnemyStatProgressionCompact {
  minLevel: number;
  maxLevel: number;
  defaultLevel: number;
  availableLevels?: number[];
  hp: EnemyStatCompactValue[];
  attack: EnemyStatCompactValue[];
  defence: EnemyStatCompactValue[];
  speed: EnemyStatCompactValue[];
  toughness: EnemyStatCompactValue[];
  effectHit: EnemyStatCompactValue[];
  effectResistance: EnemyStatCompactValue[];
}

export type EnemyStatValue =
  | { status: 'resolved'; value: import('./endgame.js').DecimalString }
  | { status: 'unavailable'; reason: 'missing-base' | 'invalid-reference' };

export interface EnemyLevelStats {
  level: number;
  hp: EnemyStatValue;
  attack: EnemyStatValue;
  defence: EnemyStatValue;
  speed: EnemyStatValue;
  toughness: EnemyStatValue;
  effectHit: EnemyStatValue;
  effectResistance: EnemyStatValue;
}

export interface EnemyStatProgression {
  minLevel: number;
  maxLevel: number;
  defaultLevel: number;
  levels: EnemyLevelStats[];
}

export interface EnemySpecialResistance {
  code: string;
  label: string;
  value: import('./endgame.js').DecimalString;
}

export interface EnemySummonReference {
  monsterId: string;
  monsterTemplateId: string;
  name: string;
  rank: string;
  weaknesses: ElementLabel[];
  href: string;
}

export interface EnemySkillPhase {
  index: number;
  skillIds: string[];
}

export type EnemySkillDamageTarget =
  | 'primary'
  | 'adjacent'
  | 'all'
  | 'each-swept'
  | 'enemy-side'
  | 'marked'
  | 'other-marked'
  | 'self'
  | 'selected';

export type EnemySkillDamageScaling = 'attack' | 'caster-max-hp' | 'target-max-hp';

export interface EnemySkillDamage {
  target?: EnemySkillDamageTarget;
  multipliers: import('./endgame.js').DecimalString[];
  scaling: EnemySkillDamageScaling;
  granularity?: 'per-hit';
}

export interface EnemySkillBounceHit {
  scaling: EnemySkillDamageScaling;
  ratio: import('./endgame.js').DecimalString;
}

export interface EnemySkillBounceCandidate {
  attackCount: number;
  condition?: 'standard' | 'special-action' | 'conditional';
  damage?: { initial: EnemySkillBounceHit; subsequent?: EnemySkillBounceHit };
}

export type EnemySkillEffectTarget =
  | 'self'
  | 'primary'
  | 'adjacent'
  | 'primary-and-adjacent'
  | 'all'
  | 'player-team'
  | 'enemy-team'
  | 'other-enemies'
  | 'summons'
  | 'selected-enemies';

export const ENEMY_STATUS_PROPERTIES = [
  'attack',
  'defence',
  'speed',
  'max-hp',
  'damage-dealt',
  'damage-taken',
  'damage-reduction',
  'resistance',
  'critical-rate',
  'critical-damage',
  'effect-resistance'
] as const;

export type EnemyStatusTarget = EnemySkillEffectTarget | 'selected-players';

export interface EnemyStatusProperty {
  property: (typeof ENEMY_STATUS_PROPERTIES)[number];
  element?: import('./elements.js').ElementType;
  unit: 'ratio' | 'points';
  value: import('./endgame.js').DecimalString;
  granularity: 'status' | 'per-layer';
}

export type EnemyPeriodicDamageScaling =
  'applier-attack' | 'applier-defence' | 'applier-max-hp' | 'target-max-hp';

export type EnemyPeriodicGranularity = 'per-tick' | 'per-layer';

export type EnemyPeriodicRatio = {
  scaling: EnemyPeriodicDamageScaling;
  ratio: import('./endgame.js').DecimalString;
  granularity: EnemyPeriodicGranularity;
};

export type EnemyStatusPeriodicDamage = {
  element: import('./elements.js').ElementType;
  extra?: EnemyPeriodicRatio;
  cap?: EnemyPeriodicRatio;
  fixedGranularity?: EnemyPeriodicGranularity;
  fixed?: import('./endgame.js').DecimalString;
} & (
  | EnemyPeriodicRatio
  | {
      scaling?: never;
      ratio?: never;
      granularity: EnemyPeriodicGranularity;
      fixed: import('./endgame.js').DecimalString;
    }
);

export type EnemyStatusCondition =
  | { kind: 'conditional' }
  | { kind: 'has-status'; target: EnemyStatusTarget; statusId: string; negated: boolean };

export interface EnemyStatusEffect {
  key: string;
  statusId?: string;
  name?: string;
  kind?: 'mind-control';
  target: EnemyStatusTarget;
  selectionLimit?: number;
  condition?: EnemyStatusCondition;
  conditionName?: string;
  alternative?: string;
  equivalentApplication?: number;
  baseChance?: import('./endgame.js').DecimalString;
  properties?: EnemyStatusProperty[];
  duration?: { turns: number };
  periodicDamage?: EnemyStatusPeriodicDamage[];
  resources?: EnemySkillResourceFact[];
  layers?: {
    initial?: number;
    max?: number;
    perStack?: number;
  };
}

export interface EnemySkillActionShift {
  kind: 'advance' | 'delay';
  ratio: import('./endgame.js').DecimalString;
  target?: EnemySkillEffectTarget;
}

type EnemyResourceDecimal = import('./endgame.js').DecimalString;

export type EnemyHealingScaling = 'caster-max-hp' | 'target-max-hp' | 'target-lost-hp';

export type EnemyResourceScaling =
  EnemyHealingScaling | 'target-current-hp' | 'caster-defence' | 'target-defence';

export type EnemyResourceAmount<Scaling extends EnemyResourceScaling = EnemyResourceScaling> =
  | { fixed: EnemyResourceDecimal; scaling?: never; ratio?: never }
  | { scaling: Scaling; ratio: EnemyResourceDecimal; fixed?: EnemyResourceDecimal };

export type EnemySkillHealing = {
  target: EnemySkillEffectTarget;
  conditional?: true;
  alternativeGroup?: number;
} & EnemyResourceAmount<EnemyHealingScaling>;

type EnemyResourceTrigger = 'on-apply' | 'on-stack' | 'per-turn' | 'on-expire' | 'when-hit';

export type EnemySkillResourceFact = {
  target: EnemyStatusTarget;
  trigger?: EnemyResourceTrigger;
  condition?: EnemyStatusCondition;
  /** Same callback operation for each member of a verified target family. */
  sharedOperation?: number;
  alternativeGroup?: number;
} & (
  | {
      kind: 'toughness';
      operation: 'reduce' | 'restore' | 'set';
      value: EnemyResourceDecimal;
      unit: 'points' | 'max-toughness-ratio' | 'current-toughness-ratio';
    }
  | {
      kind: 'shield';
      operation: 'initialize' | 'increase' | 'reduce' | 'set' | 'set-max';
      amount: EnemyResourceAmount;
    }
  | {
      kind: 'hp';
      operation: 'lose' | 'set';
      amount: EnemyResourceAmount;
      floor?: EnemyResourceDecimal;
      consumesShield?: true;
    }
  | { kind: 'healing'; amount: EnemyResourceAmount<EnemyHealingScaling>; perLayer?: true }
  | {
      kind: 'energy';
      operation: EnemySkillEnergyChange['kind'];
      value: EnemyResourceDecimal;
      unit: EnemySkillEnergyChange['unit'];
    }
  | {
      kind: 'skill-points';
      operation: 'recovery' | 'reduction' | 'set' | 'increase-max' | 'reduce-max' | 'set-max';
      value: EnemyResourceDecimal;
    }
  | { kind: 'protection'; operation: 'blocks' | 'consumption' | 'threshold'; count: number }
  | { kind: 'triggered-damage'; ratio: EnemyResourceDecimal; scaling: EnemySkillDamageScaling }
  | {
      kind: 'dot-trigger';
      ratio: EnemyResourceDecimal;
      count: 1;
      element?: import('./elements.js').ElementType;
    }
  | { kind: 'shared-damage'; totalRatio: EnemyResourceDecimal }
  | { kind: 'damage-transfer'; ratio: EnemyResourceDecimal; recipient: EnemyStatusTarget }
);

export type EnemySkillEnergyTarget = 'primary' | 'adjacent' | 'all' | 'each-swept';

export type EnemySkillHitEnergy =
  | {
      kind: 'cast';
      rows: Array<{ target: EnemySkillEnergyTarget; value: import('./endgame.js').DecimalString }>;
    }
  | { kind: 'per-hit'; value: import('./endgame.js').DecimalString }
  | {
      kind: 'per-hit';
      initial: import('./endgame.js').DecimalString;
      subsequent: import('./endgame.js').DecimalString;
    };

export interface EnemySkillEnergyChange {
  kind: 'recovery' | 'reduction' | 'set';
  unit: 'points' | 'max-energy-ratio';
  target: EnemySkillEnergyTarget;
  value: import('./endgame.js').DecimalString;
}

/** Localized identity and semantic facts for one concrete Monster's skill. */
export interface EnemySkillDetail {
  hitEnergy?: EnemySkillHitEnergy;
  energyChanges?: EnemySkillEnergyChange[];
  damage?: EnemySkillDamage[];
  applications?: Array<{
    baseChance: import('./endgame.js').DecimalString;
    statusId?: string;
    name?: string;
    target?: EnemySkillDamageTarget;
  }>;
  actionShifts?: EnemySkillActionShift[];
  healing?: EnemySkillHealing[];
  bounce?: EnemySkillBounceCandidate[];
  statusEffects?: EnemyStatusEffect[];
  resources?: EnemySkillResourceFact[];
}

export interface EnemySkill {
  id: string;
  name: string;
  description: string;
  kind: 'skill' | 'talent' | 'unknown';
  tag: SemanticTag;
  damageType?: ElementLabel;
  phases: number[];
  extraEffects: SkillExtraEffect[];
}

export interface EnemySkillBinding {
  id: string;
  detail?: EnemySkillDetail;
}

export interface HomepageVersionData {
  schemaVersion: 2;
  gameVersion: string;
  baseline: { version: string; repository: string; commit: string; digest: string };
  additions: Record<'characters' | 'light-cones' | 'relics' | 'enemies', string[]>;
}

export interface GeneratedArtifactMetadata {
  bytes: number;
  sha256: string;
  locale?: 'zh-CN' | 'en';
  schemaVersion?: number;
}

export interface PublicSiteVersion {
  gameVersion: string | null;
  dataRevision: string;
}

export interface DataManifest {
  schemaVersion: typeof DATA_MANIFEST_SCHEMA_VERSION;
  signatureInput: { schemaVersion: 1; bytes: number; sha256: string };
  ratingV2PolicyInput: { schemaVersion: 2; bytes: number; sha256: string };
  ratingV2BenchmarkInput: { schemaVersion: 4; bytes: number; sha256: string; auditSha256: string };
  playerProbabilityDigest: string;
  sourceCommit: string;
  sourceVersion: string;
  gameVersionFull: string | null;
  gameVersion: string | null;
  generatedLocales: Array<'zh-CN' | 'en'>;
  publicLocale: 'zh-CN';
  publicLocales: Array<'zh-CN' | 'en'>;
  routePaths: string[];
  enhancementComparisonIds: string[];
  locales: Record<
    'zh-CN' | 'en',
    {
      textMapCode: 'CHS' | 'EN';
      textMapDigest: string;
      counts: Record<
        'characters' | 'lightCones' | 'relics' | 'relicProperties' | 'enemies',
        number
      >;
      endgame: import('./endgame.js').EndgameManifestSummary;
      enemyOccurrences: Record<string, string[]>;
      search: {
        documents: number;
        endgameTargets: number;
        occurrenceReferences: number;
        occurrenceShards: number;
      };
      localization: {
        total: number;
        statuses: Record<
          'available' | 'absent' | 'missing' | 'empty' | 'invalid' | 'unsupported',
          number
        >;
        requirements: Record<'required' | 'optional', number>;
        visibility: Record<'emitted' | 'hidden', number>;
        fallbackUse: Record<'used' | 'notUsed', number>;
        routeReachability: Record<'reachable' | 'unreachable', number>;
        unclassified: number;
        invalidProgramStateErrors: number;
      };
      artifacts: { files: number; bytes: number };
    }
  >;
  dataRevision: string;
  artifacts: Record<string, GeneratedArtifactMetadata>;
  counts: Record<'characters' | 'lightCones' | 'relics' | 'relicProperties' | 'enemies', number>;
  routes: Record<'characters' | 'light-cones' | 'relics' | 'enemies', string[]>;
  endgame: import('./endgame.js').EndgameManifestSummary;
}
