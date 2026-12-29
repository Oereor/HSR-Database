import { ELEMENT_COLORS, type ElementType } from './elements.js';
import type { EndgameMode } from './endgame.js';
import type { RelicSetCategory, RelicSlot, SkillCategory } from './types.js';

export const gameLabelRelicSlots = [
  'HEAD',
  'HAND',
  'BODY',
  'FOOT',
  'NECK',
  'OBJECT'
] as const satisfies readonly RelicSlot[];
export const gameLabelElements = Object.keys(ELEMENT_COLORS) as ElementType[];
export const gameLabelProperties = [
  'MaxHP',
  'Attack',
  'Defence',
  'Speed',
  'MaxSP',
  'BaseHP',
  'BaseAttack',
  'BaseDefence',
  'StatusProbability',
  'StatusResistance',
  'CriticalChance',
  'CriticalDamage',
  'ElationDamageAddedRatio'
] as const;

export const gameLabelTerms = [
  'treasuresLightward',
  'gritMechanics',
  'cacophony',
  'bossTrait',
  'finalityAxiom',
  'arbitralQuadrant',
  'recommendedTypes',
  'challengeGoal',
  'regularMode',
  'starwardMode',
  'starTarget',
  'clearTarget',
  'starwardPrismaticGoal',
  'characters',
  'character',
  'lightCones',
  'lightCone',
  'relics',
  'enemyCreatures',
  'relicSet',
  'traces',
  'eidolons',
  'bonusAbility',
  'statBonus',
  'novaflare',
  'superimposition',
  'mainStat',
  'subsidiaryStats',
  'setEffect',
  'rarity',
  'path',
  'combatTypes',
  'faction',
  'trailblazeLevel',
  'equilibriumLevel',
  'supportCharacter',
  'starfaringCompanions',
  'achievements',
  'baseStats',
  'maxHp',
  'toughness',
  'weaknessTypes',
  'skillPoints',
  'toughnessReduction',
  'energyRegeneration',
  'abilityCost',
  'singleTarget',
  'aoe',
  'blast',
  'shock',
  'windShear',
  'burn',
  'bleed',
  'dominated',
  'flyingAureus',
  'wishpower',
  'cyreneOde'
] as const;
export type GameLabelTerm = (typeof gameLabelTerms)[number];

export const gameLabelSkillCategories = [
  'basic',
  'skill',
  'ultimate',
  'talent',
  'technique',
  'memosprite-skill',
  'memosprite-talent',
  'elation-skill',
  'assist',
  'aeonic-authority',
  'innate-trace'
] as const satisfies readonly SkillCategory[];

export interface GameLabels {
  skillCategories: Record<SkillCategory, string>;
  endgameModes: Record<EndgameMode, string>;
  relicCategories: Record<RelicSetCategory, string>;
  terms: Record<GameLabelTerm, string>;
  relicSlots: Record<RelicSlot, string>;
  elements: Record<ElementType, string>;
  properties: Record<(typeof gameLabelProperties)[number], string>;
}

export type PageGameLabels = Omit<GameLabels, 'skillCategories'>;
