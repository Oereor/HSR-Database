import { ENEMY_COMMON_MODIFIER_PATHS } from './enemy-skill-modifiers.js';
import { TRAINING_TABLE_NAMES } from './training-sources.js';
import { gameLabelSourceTables } from './projection/game-labels.js';
import { characterLdSourceNames } from './character-sources.js';
import { RATING_V2_TABLE_NAMES } from '../../src/lib/relic-score/v2/source-identity.js';

export const DATA_GENERATION_TABLE_NAMES = [
  ...RATING_V2_TABLE_NAMES,
  ...TRAINING_TABLE_NAMES,
  ...gameLabelSourceTables,
  'AvatarConfig',
  'AvatarConfigEnhanced',
  'AvatarEnhancedSkill',
  'AvatarEnhancedSkillTree',
  'AvatarEnhancedRank',
  'AvatarEnhancedHintConfig',
  'AvatarEnhancedSeason',
  'AvatarUltraSkillConfig',
  'MultiplePathAvatarConfig',
  'ItemConfigAvatar',
  'AvatarBaseType',
  'AvatarSkillLink',
  'AvatarSpecialSkillTree',
  'AvatarGlobalBuffConfig',
  'AvatarSeriesSkill',
  'AvatarExRankConfig',
  'AvatarServantConfig',
  'AvatarServantSkillLink',
  'AvatarSkillTreeConfig',
  'AvatarRankConfig',
  'AvatarPromotionConfig',
  'EquipmentConfig',
  'ItemConfigEquipment',
  'EquipmentSkillConfig',
  'EquipmentPromotionConfig',
  'RelicSetConfig',
  'RelicSetSkillConfig',
  'RelicConfig',
  'RelicDataInfo',
  'RelicMainAffixConfig',
  'RelicSubAffixConfig',
  'AvatarEquipRecommend',
  'AvatarRelicRecommend',
  'TeamBuildConfig',
  'TeamBuildGroupConfig',
  'ItemComefrom',
  'MonsterTemplateConfig',
  'MonsterCamp',
  'MonsterConfig',
  'MonsterSkillConfig',
  'MonsterStatusConfig',
  'HardLevelGroup',
  'EliteGroup',
  'ExtraEffectConfig',
  'ChallengeBossMazeExtra',
  'MonsterGuideConfig',
  'MonsterGuideTag'
] as const;

export const ENDGAME_TABLE_NAMES = [
  'ScheduleDataChallengeMaze',
  'ScheduleDataGlobal',
  'ChallengeGroupConfig',
  'ChallengeMazeConfig',
  'ChallengeMazeTierce',
  'ChallengeTargetConfig',
  'ScheduleDataChallengeStory',
  'ChallengeStoryGroupConfig',
  'ChallengeStoryMazeConfig',
  'ChallengeStoryMazeTierce',
  'ChallengeStoryTargetConfig',
  'ScheduleDataChallengeBoss',
  'ChallengeBossGroupConfig',
  'ChallengeBossMazeConfig',
  'ChallengeBossMazeTierce',
  'ChallengeBossTargetConfig',
  'ChallengePeakGroupConfig',
  'ChallengePeakConfig',
  'ChallengePeakBossConfig',
  'ChallengePeakCommonConst',
  'BattleTargetConfig',
  'PlaneEvent',
  'StageConfig',
  'StageInvasionConfig',
  'StageInvasionBuff',
  'MonsterConfig',
  'MonsterSkillConfig',
  'MonsterTemplateConfig',
  'HardLevelGroup',
  'EliteGroup',
  'InfiniteEliteGroup',
  'StageInfiniteGroup',
  'StageInfiniteWaveConfig',
  'StageInfiniteMonsterGroup',
  'ChallengeStoryGroupExtra',
  'ChallengeBossGroupExtra',
  'ChallengeBossMazeExtra',
  'MonsterGuideConfig',
  'MonsterGuideTag',
  'ExtraEffectConfig',
  'MazeBuff',
  'BattleEventConfig'
] as const;

export const CHARACTER_NAME_TABLE_NAMES = [
  'AvatarConfig',
  'AvatarConfigLD',
  'AvatarBaseType',
  'MultiplePathAvatarConfig',
  'FateRinOwner'
] as const;

export const ASSET_REQUIREMENT_TABLE_NAMES = ['AvatarPlayerIcon'] as const;

export const TURN_BASED_DEPLOYMENT_TABLE_NAMES = [
  ...new Set([
    ...DATA_GENERATION_TABLE_NAMES,
    ...characterLdSourceNames,
    ...ENDGAME_TABLE_NAMES,
    ...CHARACTER_NAME_TABLE_NAMES,
    ...ASSET_REQUIREMENT_TABLE_NAMES
  ])
].sort((left, right) => left.localeCompare(right));

export const TURN_BASED_TEXT_MAP_PATHS = [
  'TextMap/TextMapCHS.json',
  'TextMap/TextMapEN.json'
] as const;

export const TURN_BASED_CONFIG_PATHS = [
  'Config/ConfigCharacter/Monster/',
  'Config/ConfigAbility/Monster/',
  'Config/ConfigAbility/BattleEvent/',
  ...ENEMY_COMMON_MODIFIER_PATHS
] as const;

export const TURN_BASED_DEPLOYMENT_PATHS = [
  ...TURN_BASED_DEPLOYMENT_TABLE_NAMES.map((name) => `ExcelOutput/${name}.json`),
  ...TURN_BASED_TEXT_MAP_PATHS,
  ...TURN_BASED_CONFIG_PATHS
];
