import { getGameLabels, getPublicSiteVersion } from '$lib/server/generated';

export const prerender = true;
export const trailingSlash = 'always';

export async function load({ locals }) {
  const [siteVersion, gameLabels] = await Promise.all([
    getPublicSiteVersion(),
    getGameLabels(locals.locale)
  ]);
  const { terms, elements, properties, relicSlots, relicCategories, endgameModes } = gameLabels;
  return {
    locale: locals.locale,
    siteVersion,
    gameLabels: { terms, elements, properties, relicSlots, relicCategories, endgameModes },
    siteUrl: (process.env.PUBLIC_SITE_URL || 'http://localhost:5173').replace(/\/$/, '')
  };
}
