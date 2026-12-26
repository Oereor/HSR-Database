import { expect, test } from '@playwright/test';

const fallbackPath = '/generated-assets/utility/missing-image.png';
const fallbackUrl = new RegExp(`url\\(.*${fallbackPath.replace('.', '\\.')}.*\\)`);

test.beforeEach(async ({ page }) => {
  await page.route('**/*.svg', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="gold"/></svg>'
    })
  );
  await page.route('**/broken.png', (route) =>
    route.fulfill({
      contentType: 'image/png',
      body: 'not a decodable image'
    })
  );
  await page.route(`**${fallbackPath}`, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="gray"/></svg>'
    })
  );
});

test('decoding failure preserves the slot and recovers on every source change', async ({
  page
}) => {
  await page.goto('/');
  const stage = page.locator('.stage');
  const source = page.getByLabel('Source');
  await expect(stage.locator('img')).toBeVisible();
  await expect
    .poll(() => stage.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(120);
  const before = await stage.boundingBox();
  await source.selectOption('/broken.png');
  await expect(stage.locator('[data-image-fallback]')).toHaveCSS('background-image', fallbackUrl);
  await expect(stage).toHaveAttribute('data-missing', 'true');
  await expect(stage.getByRole('img', { name: 'Synthetic entity' })).toBeVisible();
  expect(await stage.boundingBox()).toEqual(before);
  await expect(stage.locator('[data-image-fallback]')).toHaveCSS('place-items', 'center');
  for (const src of ['/valid-b.svg', '/valid-a.svg']) {
    await source.selectOption(src);
    await expect(stage.locator('img')).toHaveAttribute('src', src);
    await expect(stage).toHaveAttribute('data-missing', 'false');
  }
  // Returning to a previously failed URL must issue a fresh attempt.
  await page.route('**/broken.png', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="8"/>'
    })
  );
  await source.selectOption('/broken.png');
  await expect
    .poll(() => stage.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(12);
});

test('empty sources do not create requests; decorative failures stay silent', async ({ page }) => {
  await page.goto('/');
  const stage = page.locator('.stage');
  await page.getByLabel('Source').selectOption({ label: 'Whitespace' });
  await expect(stage.locator('img')).toHaveCount(0);
  await expect(stage.locator('[data-image-fallback]')).toHaveCSS('background-image', fallbackUrl);
  await page.getByLabel('Decorative').check();
  await expect(stage.locator('*')).toHaveCount(0);
  await page.getByLabel('Source').selectOption('/broken.png');
  await expect(stage).toHaveAttribute('data-missing', 'true');
  await expect(stage.locator('*')).toHaveCount(0);
  await page.getByLabel('Source').selectOption('/valid-a.svg');
  await expect(stage.locator('img')).toHaveAttribute('alt', '');
});

test('a failed fallback request preserves the slot and accessible name without retrying', async ({
  page
}) => {
  let fallbackRequests = 0;
  await page.route(`**${fallbackPath}`, (route) => {
    fallbackRequests++;
    return route.abort();
  });
  await page.goto('/');
  const stage = page.locator('.stage');
  const before = await stage.boundingBox();
  await page.getByLabel('Source').selectOption({ label: 'Missing' });
  const fallback = stage.getByRole('img', { name: 'Synthetic entity' });
  await expect(fallback).toHaveCSS('background-image', fallbackUrl);
  await expect.poll(() => fallbackRequests).toBe(1);
  expect(await stage.boundingBox()).toEqual(before);
  await page.getByLabel('Source').selectOption('/valid-b.svg');
  await expect(stage.locator('img')).toHaveAttribute('src', '/valid-b.svg');
  await expect(stage.locator('[data-image-fallback]')).toHaveCount(0);
  expect(fallbackRequests).toBe(1);
});

test('late errors from a replaced image cannot fail the new source', async ({ page }) => {
  await page.goto('/');
  const oldImage = await page.locator('.stage img').elementHandle();
  await page.getByLabel('Source').selectOption('/valid-b.svg');
  await expect(page.locator('.stage img')).toHaveAttribute('src', '/valid-b.svg');
  await oldImage!.evaluate((image) => image.dispatchEvent(new Event('error')));
  await expect(page.locator('.stage')).toHaveAttribute('data-missing', 'false');
  await expect(page.locator('.stage img')).toBeVisible();
});

test('hydrates an image whose error event fired before listeners were attached', async ({
  page
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/hydration');
  await expect
    .poll(() =>
      page
        .locator('#app img')
        .evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth === 0)
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Hydrate' }).click();
  await expect(page.locator('#app [data-image-fallback]')).toHaveCSS(
    'background-image',
    fallbackUrl
  );
  expect(errors).toEqual([]);
});

test('a mask inherits its local tone and unmounts on image failure', async ({ page }) => {
  await page.goto('/');
  const stage = page.locator('.icon-stage');
  const icon = stage.locator('[data-monochrome-icon]');
  await expect(icon).toHaveCSS('width', '36px');
  await expect(icon).toHaveCSS('mask-image', /valid-a\.svg/);
  await expect(stage.getByRole('img', { name: 'Synthetic icon' })).toHaveCount(1);
  await stage.evaluate((node) => {
    node.style.color = 'seagreen';
  });
  await expect(icon).toHaveCSS('background-color', 'rgb(46, 139, 87)');
  const source = page.getByLabel('Source');
  await source.selectOption('/broken.png');
  await expect(stage).toHaveAttribute('data-missing', 'true');
  await expect(icon).toHaveCount(0);
  await expect(stage.getByRole('img', { name: 'Synthetic icon' })).toHaveCSS(
    'background-image',
    fallbackUrl
  );
  await source.selectOption('/valid-b.svg');
  await expect(icon).toHaveCSS('mask-image', /valid-b\.svg/);
  await expect(stage).toHaveAttribute('data-missing', 'false');
  await page.getByLabel('Decorative').check();
  await source.selectOption({ label: 'Whitespace' });
  await expect(stage.locator('*')).toHaveCount(0);
});

test('semantic labels tint element symbols while retaining character artwork', async ({ page }) => {
  await page.route('**/generated-assets/**/*.png', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="30" fill="gold"/></svg>'
    })
  );
  await page.goto('/');
  const element = page.locator('[data-icon-kind="element"]');
  const character = page.locator('[data-icon-kind="character"]');
  await expect(element.locator('[data-monochrome-icon]')).toHaveCSS(
    'background-color',
    'rgb(102, 51, 153)'
  );
  await expect(element.locator('[data-monochrome-icon]')).toHaveCSS('mask-image', /Fire\.png/);
  await expect(element.locator('.semantic-icon-label__text')).toHaveCSS(
    'color',
    'rgb(102, 51, 153)'
  );
  await expect(character.locator('[data-monochrome-icon]')).toHaveCount(0);
  await expect(character.locator('img')).toHaveCSS('filter', 'none');
  await expect(character.locator('img')).toHaveCSS('opacity', '1');
});
