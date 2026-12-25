import { ELEMENT_COLORS, type ElementType } from './elements.js';
import type { RelicSlot } from './types.js';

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

export interface GameLabels {
  relicSlots: Record<RelicSlot, string>;
  elements: Record<ElementType, string>;
  properties: Record<(typeof gameLabelProperties)[number], string>;
}
