import { json } from '@sveltejs/kit';
import { isLocale } from '$lib/paraglide/runtime.js';
import { getEnemyOccurrenceArtifact, getEnemyOccurrenceIndex } from '$lib/server/generated';
import { getEnemyCardImageUrl } from '$lib/server/enemy-assets';
import { assertEnemyOccurrenceShard } from '$lib/domain/enemy-occurrences';
import type { RequestHandler } from './$types';

export const prerender = true;

export async function entries() {
  const index = await getEnemyOccurrenceIndex();
  return (['zh-CN', 'en'] as const).flatMap((locale) =>
    Object.keys(index[locale]).map((templateId) => ({ locale, templateId }))
  );
}

export const GET: RequestHandler = async ({ params: { locale, templateId } }) => {
  if (!isLocale(locale) || !/^\d+$/.test(templateId)) return new Response(null, { status: 404 });
  const index = await getEnemyOccurrenceIndex();
  const ids = index[locale][templateId];
  if (!ids) return new Response(null, { status: 404 });
  const [shard, portraitUrl] = await Promise.all([
    getEnemyOccurrenceArtifact(locale, templateId),
    getEnemyCardImageUrl(Number(templateId))
  ]);
  assertEnemyOccurrenceShard(shard, locale, templateId, ids);
  if (portraitUrl)
    for (const rows of Object.values(shard.variants))
      for (const row of rows) row.occurrence.portraitUrl = portraitUrl;
  return json({ ...shard, revision: index.revision });
};
