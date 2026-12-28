import type { GameLabels } from './domain/game-labels.js';
import { m } from './paraglide/messages.js';
import { canonicalHref, localizedHref } from './i18n/routing.js';
import type { Locale } from './paraglide/runtime.js';

export { NAVIGATION_ICON_KEYS, type NavigationIconKey } from './domain/navigation-icons.js';

export function getNavigationItems(locale: Locale, labels: GameLabels['terms']) {
  return [
    {
      id: 'overview',
      href: '/',
      label: m.navigation_overview({}, { locale }),
      iconKey: 'overview'
    },
    {
      id: 'player',
      href: '/player',
      label: m.navigation_player({}, { locale }),
      iconKey: 'player'
    },
    {
      id: 'characters',
      href: '/characters',
      label: labels.characters,
      iconKey: 'characters'
    },
    {
      id: 'light-cones',
      href: '/light-cones',
      label: labels.lightCones,
      iconKey: 'light-cones'
    },
    {
      id: 'relics',
      href: '/relics',
      label: labels.relics,
      iconKey: 'relics'
    },
    {
      id: 'enemies',
      href: '/enemies',
      label: m.navigation_enemies({}, { locale }),
      iconKey: 'enemies'
    },
    {
      id: 'endgame',
      href: '/endgame',
      label: labels.treasuresLightward,
      iconKey: 'endgame'
    }
  ] as const;
}

export function isNavigationItemActive(pathname: string, item: { href: string }): boolean {
  const canonical = canonicalHref(pathname);
  const itemHref = canonicalHref(item.href);
  return itemHref === '/' ? canonical === '/' : canonical.startsWith(itemHref);
}

export function localizedNavigationItems(locale: Locale, labels: GameLabels['terms']) {
  return getNavigationItems(locale, labels).map((item) => ({
    ...item,
    href: localizedHref(item.href, locale)
  }));
}
