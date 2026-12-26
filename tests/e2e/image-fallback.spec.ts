import { expect, test } from '@playwright/test';

const missingImage = /\/generated-assets\/utility\/missing-image\.png/;

for (const [locale, localePrefix] of [
  ['zh-CN', ''],
  ['en', '/en']
] as const) {
  test(`character pages render their archived ex-eidolon icons in ${locale}`, async ({ page }) => {
    for (const [characterId, rankId] of [
      ['1204', '120401'],
      ['1213', '121301'],
      ['1308', '130801']
    ]) {
      await page.goto(`${localePrefix}/characters/${characterId}/`);
      const card = page.locator(`[data-eidolon-kind="ex-rank"][data-eidolon-id="${rankId}"]`);
      const image = card.locator('img.rank-icon');
      await image.scrollIntoViewIfNeeded();
      await expect(image).toBeVisible();
      await expect(image).toHaveAttribute(
        'src',
        `/generated-assets/character-details/icons/ex-rank--${rankId}.png`
      );
      await expect
        .poll(() =>
          image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])
        )
        .toEqual([64, 64]);
      await expect(card.locator('[data-image-fallback]')).toHaveCount(0);
    }
  });
}

const detailSlots = [
  { route: '/characters/1304/', selector: '.detail-artwork-stage' },
  { route: '/light-cones/23023/', selector: '.detail-artwork-stage' },
  { route: '/enemies/1002015/', selector: '.detail-artwork-stage' },
  { route: '/relics/101/', selector: '.relic-icon-stage--hero' }
];

for (const { route, selector } of detailSlots) {
  test(`content image failure keeps the detail layout: ${route}`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(route);
    await expect(page.locator('.site-shell')).toHaveAttribute('data-app-ready', 'true');
    const stage = page.locator(selector).first();
    const image = stage.locator('img');
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth))
      .toBeGreaterThan(0);
    const before = await stage.boundingBox();
    await image.evaluate((node) => node.dispatchEvent(new Event('error')));
    const fallback = stage.locator('[data-image-fallback]');
    await expect(fallback).toHaveCSS('background-image', missingImage);
    await expect(fallback).toBeVisible();
    await expect(fallback).toHaveCSS('place-items', 'center');
    await expect(fallback).toHaveCSS('transform', 'none');
    expect(await stage.boundingBox()).toEqual(before);
    await page.screenshot({ path: testInfo.outputPath('missing-image.png') });
    expect(errors).toEqual([]);
  });
}

test('homepage collages disappear on request failure while content cards retain placeholders', async ({
  page
}, testInfo) => {
  await page.route('**/generated-assets/**', (route) => route.abort());
  await page.route(missingImage, (route) => route.continue());
  await page.goto('/');
  await expect(page.locator('.site-shell')).toHaveAttribute('data-app-ready', 'true');
  await expect(page.locator('.home-hero__collage img')).toHaveCount(0);
  await expect(page.locator('.home-hero__collage [data-image-fallback]')).toHaveCount(0);
  const artwork = page
    .locator('[data-homepage-category="new-characters"] .entity-overview-card__artwork')
    .first();
  await artwork.scrollIntoViewIfNeeded();
  const fallback = artwork.locator('[data-image-fallback]');
  await expect(fallback).toHaveCSS('background-image', missingImage);
  const frame = await artwork.boundingBox();
  const mark = await fallback.boundingBox();
  expect(Math.abs(mark!.x + mark!.width / 2 - frame!.x - frame!.width / 2)).toBeLessThan(2);
  expect(Math.abs(mark!.y + mark!.height / 2 - frame!.y - frame!.height / 2)).toBeLessThan(2);
  await page.screenshot({ path: testInfo.outputPath('home-missing-images.png') });
});

test('overview hero artwork is decorative when requests fail', async ({ page }) => {
  await page.route('**/generated-assets/characters/**', (route) => route.abort());
  await page.goto('/characters/');
  await expect(page.locator('.site-shell')).toHaveAttribute('data-app-ready', 'true');
  await expect(page.locator('.overview-hero__artwork img:visible')).toHaveCount(0);
  await expect(page.locator('.overview-hero__artwork [data-image-fallback]')).toHaveCount(0);
});

test('archive preview and reviewed enemy absence use the declared image format and fallback', async ({
  page
}) => {
  await page.goto('/en/characters/');
  const preview = page.locator('a[href="/en/characters/1514/"] img[src$=".webp"]').first();
  await preview.scrollIntoViewIfNeeded();
  const src = await preview.getAttribute('src');
  expect(src).toMatch(/\/generated-assets\//);
  expect((await page.request.get(src!)).headers()['content-type']).toContain('image/webp');
  await expect
    .poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);

  await page.route('**/generated-assets/enemies/figures/**', (route) => route.abort());
  await page.goto('/en/enemies/2002020/');
  const art = page.locator('[data-enemy-portrait]').first();
  await expect(art.locator('img')).toHaveCount(0);
  await expect(art.locator('[data-image-fallback]')).toHaveCSS('background-image', missingImage);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`character comparison uses a circular side avatar in ${colorScheme} mode`, async ({
    page
  }) => {
    await page.addInitScript(
      (theme) => localStorage.setItem('hsr-database-theme', theme),
      colorScheme
    );
    await page.goto('/characters/1005/enhancement-comparison/');
    await expect(page.locator('html')).toHaveCSS('color-scheme', colorScheme);
    const avatar = page.locator('img[src*="/characters/icons/"]').first();
    await expect(avatar).toBeVisible();
    await expect
      .poll(() =>
        avatar.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])
      )
      .toEqual([128, 128]);
    expect(
      await avatar.evaluate((image) => parseFloat(getComputedStyle(image).borderRadius))
    ).toBeGreaterThanOrEqual(20);
  });
}

test('missing ability icons retain identity while supporting stat icons disappear', async ({
  page
}, testInfo) => {
  await page.route('**/generated-assets/character-details/**', (route) => route.abort());
  await page.goto('/characters/1407/');
  await expect(page.locator('.site-shell')).toHaveAttribute('data-app-ready', 'true');
  for (const selector of [
    '#skills [data-skill-id]',
    '#traces [data-trace-type="ability"]',
    '#eidolons [data-eidolon-id]'
  ]) {
    const slot = page.locator(selector).first();
    await slot.scrollIntoViewIfNeeded();
    await expect(slot.locator('[data-image-fallback]')).toHaveCSS('background-image', missingImage);
    await expect(slot.getByRole('heading').first()).not.toBeEmpty();
  }
  await expect(page.locator('#stats .inspection-stat-label img')).toHaveCount(0);
  await expect(page.locator('#stats [data-image-fallback]')).toHaveCount(0);
  await expect(page.locator('#stats [data-base-stat="hp"] strong')).not.toBeEmpty();
  await page.locator('#eidolons').scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('ability-missing-images.png') });
});
