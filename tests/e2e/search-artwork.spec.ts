import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  endgameOccurrenceLocatorKey,
  type EndgameOccurrenceShard,
  type GlobalSearchIndex
} from '../../src/lib/domain/search-index';

for (const locale of ['zh-CN', 'en'] as const) {
  const index = JSON.parse(
    readFileSync(`static/generated/${locale}/search.json`, 'utf8')
  ) as GlobalSearchIndex;
  const target = index.endgameTargets.find(({ id }) => id === '3024020')!;
  const prefix = locale === 'en' ? '/en' : '';
  const selector = '[data-endgame-enemy-card][data-template-id="3024020"]';

  test(`${locale} Search delivers the same loaded Sam portrait as Endgame detail`, async ({
    page,
    request
  }) => {
    const response = await request.get(`/generated/${locale}/endgame-occurrences/${target.id}`);
    expect(response.ok()).toBe(true);
    const shard = (await response.json()) as EndgameOccurrenceShard;
    const occurrence = target.occurrences[0].locator;
    const item = shard.occurrences[endgameOccurrenceLocatorKey(occurrence)];
    const imageUrl = item.occurrence.portraitUrl!;
    expect(imageUrl).toMatch(/^\/generated-assets\/enemies\/icons\//);
    expect((await request.get(imageUrl)).ok()).toBe(true);
    await page.goto(`${prefix}/search/?q=${encodeURIComponent(target.name)}`);
    const card = page.locator(selector).first();
    await card.scrollIntoViewIfNeeded();
    const image = card.locator('[data-enemy-portrait]');
    await expect(image).toHaveAttribute('src', imageUrl);
    await expect
      .poll(() => image.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
      .toBe(true);
    const encounter = new URLSearchParams({ encounter: occurrence.encounterId });
    await page.goto(`${prefix}/endgame/${occurrence.mode}/${occurrence.groupId}/?${encounter}`);
    const detailImage = page
      .locator(`${selector}[data-monster-id="${occurrence.monsterId}"]`)
      .first()
      .locator('[data-enemy-portrait]');
    await detailImage.scrollIntoViewIfNeeded();
    await expect(detailImage).toHaveAttribute('src', imageUrl);
    await expect
      .poll(() =>
        detailImage.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)
      )
      .toBe(true);
    await page.goto(`${prefix}/enemies/${target.id}/`);
    const figureUrl = imageUrl.replace('/icons/', '/figures/');
    const ordinaryImage = page.locator(`[data-enemy-portrait] img[src="${figureUrl}"]`);
    await ordinaryImage.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        ordinaryImage.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)
      )
      .toBe(true);
    await page.goto(`${prefix}/enemies/?sort=id`);
    await expect(page.locator('.site-shell')).toHaveAttribute('data-app-ready', 'true');
    const overviewImage = page
      .locator(`a[href^="${prefix}/enemies/"] img[src^="/generated-assets/enemies/icons/"]`)
      .first();
    await overviewImage.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        overviewImage.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)
      )
      .toBe(true);
  });

  test(`${locale} Search preserves fallback on portrait request failure`, async ({ page }) => {
    let attempted = false;
    await page.route('**/generated-assets/enemies/icons/Monster_3024020.webp', async (route) => {
      attempted = true;
      await route.fulfill({ status: 404, body: '' });
    });
    await page.goto(`${prefix}/search/?q=${encodeURIComponent(target.name)}`);
    const card = page.locator(selector).first();
    await card.scrollIntoViewIfNeeded();
    await expect.poll(() => attempted).toBe(true);
    await expect(card.locator('[data-enemy-portrait]')).toHaveCount(0);
    await expect(card).toContainText(target.name);
    await expect(card.locator('[data-image-fallback]')).toBeVisible();
    await expect(card.locator('[data-image-fallback]')).toHaveCSS(
      'background-image',
      /\/generated-assets\/utility\/missing-image\.png/
    );
  });
}

test('unsupported occurrence locale is not served from another locale', async ({ request }) => {
  expect((await request.get('/generated/fr/endgame-occurrences/3024020')).status()).toBe(404);
});
