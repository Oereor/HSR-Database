export const NAVIGATION_ICON_KEYS = [
  'overview',
  'player',
  'characters',
  'light-cones',
  'relics',
  'enemies',
  'endgame'
] as const;

export type NavigationIconKey = (typeof NAVIGATION_ICON_KEYS)[number];
