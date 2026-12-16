import { expect, test, type Page } from '@playwright/test';
import { setSliderValue } from '../helpers/slider';

const storageKey = 'hsr-database-theme';
const settings = '[data-settings-trigger]';
const panel = '[data-settings-panel]';
const sidebar = '[data-slot="sidebar-trigger"]';
const ready = (page: Page) =>
  expect(page.locator('.site-shell')).toHaveAttribute('data-app-ready', 'true');

async function openSettings(page: Page, isMobile: boolean) {
  await ready(page);
  if (isMobile) await page.locator(sidebar).click();
  await page.locator(settings).click();
  await expect(page.locator(panel)).toBeInViewport({ ratio: 0.95 });
}

async function expectTheme(page: Page, mode: 'light' | 'dark') {
  const root = page.locator('html');
  await expect(root).toHaveCSS('color-scheme', mode);
  await expect(page.locator('html.dark.light')).toHaveCount(0);
  await expect(root).toHaveClass(new RegExp('\\b' + mode + '\\b'));
  const meta = page.locator('meta[name="theme-color"]');
  await expect(meta).toHaveAttribute('content', mode === 'light' ? /^#f5f5f5$/i : /^#050505$/);
  await expect(page.locator('body')).toHaveCSS(
    'background-color',
    mode === 'light' ? 'rgb(245, 245, 245)' : 'rgb(5, 5, 5)'
  );
}

async function heroColors(page: Page) {
  const badge = page.locator('.hero-identity-metadata [data-icon-kind="element"]');
  const labelColor = await badge
    .locator('.semantic-icon-label__text')
    .evaluate((label) => getComputedStyle(label).color);
  const icon = badge.locator('[data-monochrome-icon]');
  await expect(icon).toBeVisible();
  await expect(icon).toHaveCSS('mask-image', /^url\(/);
  await expect(icon).toHaveCSS('background-color', labelColor);
  await expect
    .poll(() => icon.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  const portrait = page.locator('[data-character-portrait="1001"] img');
  await expect(portrait).toHaveCSS('filter', 'none');
  await expect
    .poll(() => portrait.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  return { labelColor, source: await portrait.getAttribute('src') };
}

test('preferences persist through navigation, reload and language changes', async ({
  page,
  isMobile
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/characters/1001/');
  await ready(page);
  await expectTheme(page, 'dark');
  const before = await heroColors(page);
  await openSettings(page, isMobile);
  const options = page.locator(panel);
  await expect(options.locator('[data-theme-option="dark"]')).toHaveAttribute(
    'aria-checked',
    'true'
  );
  const darkPanel = await options.evaluate((node) => getComputedStyle(node).backgroundColor);
  await options.locator('[data-theme-option="light"]').click();
  await expectTheme(page, 'light');
  await expect(options).not.toHaveCSS('background-color', darkPanel);
  await expect(options.locator('[data-theme-option="light"]')).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await page.keyboard.press('Escape');
  await expect(page.locator(settings)).toBeFocused();
  const after = await heroColors(page);
  expect(after.labelColor).not.toBe(before.labelColor);
  expect(after.source).toBe(before.source);
  await page.locator('.primary-navigation a[href="/characters/"]').click();
  await expect(page).toHaveURL('/characters/');
  await expectTheme(page, 'light');
  await page.reload();
  await ready(page);
  await expectTheme(page, 'light');
  if (!isMobile) {
    await page.locator(sidebar).click();
    await expect(page.locator('[data-slot="sidebar"][data-state]')).toHaveAttribute(
      'data-state',
      'expanded'
    );
  }
  await openSettings(page, isMobile);
  await page.locator('a[data-locale="en"]').click();
  await expect(page).toHaveURL('/en/characters/');
  await ready(page);
  await expectTheme(page, 'light');
});

test('only system mode tracks changes to the OS color scheme', async ({ page, isMobile }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await openSettings(page, isMobile);
  const system = page.locator('[data-theme-option="system"]');
  await system.click();
  await expectTheme(page, 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'light');
  await expect(system).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await openSettings(page, isMobile);
  await expect(system).toHaveAttribute('aria-checked', 'true');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'dark');
  for (const choice of ['light', 'system', 'light', 'dark']) {
    await page.locator(`[data-theme-option="${choice}"]`).click();
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('[data-theme-option="dark"]')).toHaveAttribute('aria-checked', 'true');
  await expectTheme(page, 'dark');
});

test('a direct static detail paints light before hydration and themes a trace notice', async ({
  page
}) => {
  await page.addInitScript((key) => localStorage.setItem(key, 'light'), storageKey);
  const hydration = Promise.withResolvers<void>();
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (/hydration[_ ](mismatch|html_changed|attribute_changed)/i.test(msg.text()))
      errors.push(msg.text());
  });
  // Hold the client modules until the browser reports its first contentful paint.
  await page.route('**/_app/immutable/**/*.js', async (route) => {
    await hydration.promise;
    await route.continue();
  });
  try {
    await page.goto('/characters/1001/', { waitUntil: 'commit' });
    await page.waitForFunction(
      () => performance.getEntriesByName('first-contentful-paint').length > 0
    );
    await expect(page.locator('.site-shell')).not.toHaveAttribute('data-app-ready', 'true');
    await expectTheme(page, 'light');
  } finally {
    hydration.resolve();
  }
  await ready(page);
  await expectTheme(page, 'light');
  expect(errors).toEqual([]);
  await expect(page.locator('#training')).toHaveAttribute('data-training-state', 'ready');
  const level = page.locator('#training-character-level-1001');
  await setSliderValue(level, 70);
  await setSliderValue(level, 75);
  const node = page.locator('[data-training-tree] [data-point-id="1001209"]');
  await expect(node).toHaveAttribute('aria-pressed', 'false');
  const inactive = await node.evaluate((el) => getComputedStyle(el).backgroundColor);
  await node.press('Space');
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  await expect(node).not.toHaveCSS('background-color', inactive);
  await expect(node.locator('[data-monochrome-icon]')).toHaveCSS('background-color', inactive);
  await page.locator('[data-training-tree] [data-point-id="1001210"]').click();
  const toast = page.locator(
    '[data-sonner-toaster][data-sonner-theme="light"] [data-sonner-toast]'
  );
  await expect(toast).toBeVisible();
  await expect(toast).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});

for (const state of ['invalid', 'unavailable']) {
  test(`a usable dark default survives ${state} preference storage`, async ({ page, isMobile }) => {
    await page.addInitScript(
      ({ key, state }) => {
        if (state === 'invalid') {
          localStorage.setItem(key, 'unknown');
          return;
        }
        const { getItem, setItem } = Storage.prototype;
        Storage.prototype.getItem = function (name) {
          if (name === key) throw new DOMException('Blocked', 'SecurityError');
          return getItem.call(this, name);
        };
        Storage.prototype.setItem = function (name, value) {
          if (name === key) throw new DOMException('Blocked', 'SecurityError');
          setItem.call(this, name, value);
        };
      },
      { key: storageKey, state }
    );
    await page.goto('/');
    await openSettings(page, isMobile);
    await expectTheme(page, 'dark');
    await page.locator('[data-theme-option="light"]').click();
    await expectTheme(page, 'light');
  });
}
