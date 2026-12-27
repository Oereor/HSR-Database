import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { Manifest } from 'vite';
import { readChangelogIndex } from '../../scripts/changelog';
import { CHANGELOG_READ_IDS_KEY } from '../../src/lib/domain/changelog';

const entries = await readChangelogIndex();
const latest = entries[0];
const historyIds = entries.map(({ id }) => id);
const dialogFor = (page: Page) =>
  page.getByRole('dialog').filter({
    has: page.locator('#changelog-dialog-title')
  });
const readIds = (page: Page) =>
  page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '[]') as string[],
    CHANGELOG_READ_IDS_KEY
  );

async function openChangelog(page: Page, isMobile: boolean) {
  if (isMobile) await page.locator('[data-slot="sidebar-trigger"]').click();
  await page.locator('.changelog-trigger:visible').first().click();
}

test('opens the latest entry on first visit and recognizes it across reload and locale', async ({
  page,
  isMobile
}) => {
  await page.goto('/');
  await page.evaluate((key) => localStorage.removeItem(key), CHANGELOG_READ_IDS_KEY);
  await page.reload();

  const dialog = dialogFor(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('article')).toHaveAttribute('data-changelog-id', latest.id);
  await expect(dialog.locator('.markdown-prose')).not.toBeEmpty();
  await dialog.locator('.changelog-dialog__close').click();
  await expect(dialog).toBeHidden();
  expect(new Set(await readIds(page))).toEqual(new Set(historyIds));

  for (const path of ['/', '/en/']) {
    await page.goto(path);
    await expect(page.locator('.site-shell')).toHaveAttribute('data-app-ready', 'true');
    await expect(dialog).toBeHidden();
  }
  await openChangelog(page, isMobile);
  await expect(dialog.locator('article')).toHaveAttribute('data-changelog-id', latest.id);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('.changelog-trigger:visible').first()).toBeFocused();
});

test('acknowledges same-day entries individually and only after their bodies render', async ({
  page
}) => {
  const first = entries.find((entry, index) => entry.date === entries[index + 1]?.date)!;
  const second = entries[entries.indexOf(first) + 1];
  await page.goto('/');
  await page.evaluate(({ key, ids }) => localStorage.setItem(key, JSON.stringify(ids)), {
    key: CHANGELOG_READ_IDS_KEY,
    ids: historyIds.filter((id) => id !== first.id && id !== second.id)
  });
  await page.reload();
  const dialog = dialogFor(page);
  await expect(dialog.locator('article')).toHaveAttribute('data-changelog-id', first.id);
  await expect(dialog.locator('.markdown-prose')).not.toBeEmpty();
  await dialog.locator('.changelog-dialog__close').click();
  expect(await readIds(page)).toContain(first.id);
  expect(await readIds(page)).not.toContain(second.id);

  await page.goto('/en/');
  await expect(dialog.locator('article')).toHaveAttribute('data-changelog-id', second.id);
  await expect(dialog.locator('.markdown-prose')).not.toBeEmpty();
  await page.keyboard.press('Escape');
  expect(await readIds(page)).toContain(second.id);
});

test('requests only the selected body and keeps titles, dates and selection localized', async ({
  page,
  isMobile
}) => {
  test.skip(process.env.PLAYER_MOCK_ENABLED === '1', 'Body chunk names are from the static build');
  const manifest = JSON.parse(
    await readFile('.svelte-kit/output/client/.vite/manifest.json', 'utf8')
  ) as Manifest;
  const bodyFiles = Object.values(manifest).filter(
    ({ src }) => src?.startsWith('src/lib/content/changelog/') && src.endsWith('.svx')
  );
  const filePaths = new Set(bodyFiles.map(({ file }) => '/' + file));
  const requested = new Set<string>();
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (filePaths.has(path)) requested.add(path);
  });

  const selectedHistory = entries.at(-1)!;
  for (const locale of ['zh-CN', 'en'] as const) {
    const chunk = (id: string) =>
      '/' + manifest[`src/lib/content/changelog/${locale}/${id}.svx`].file;
    requested.clear();
    await page.goto(locale === 'en' ? '/en/' : '/');
    await expect(page.locator('.site-shell')).toHaveAttribute('data-app-ready', 'true');
    expect(requested.size).toBe(0);
    await openChangelog(page, isMobile);
    const dialog = dialogFor(page);
    await expect(dialog.locator('.markdown-prose')).not.toBeEmpty();
    expect([...requested]).toEqual([chunk(latest.id)]);

    if (isMobile) {
      const picker = dialog.getByRole('combobox');
      await picker.tap();
      const choices = dialog.getByRole('listbox');
      await expect(choices.getByRole('option', { selected: true })).toHaveAttribute(
        'data-value',
        latest.id
      );
      await choices
        .getByRole('option')
        .and(page.locator(`[data-value="${selectedHistory.id}"]`))
        .tap();
      await expect(picker).toContainText(selectedHistory.titles[locale]);
    } else {
      const navigation = dialog.getByRole('navigation');
      await expect(navigation.locator('[aria-current="true"]')).toHaveAttribute(
        'data-changelog-id',
        latest.id
      );
      const history = navigation.locator(`[data-changelog-id="${selectedHistory.id}"]`);
      await history.click();
      await expect(history).toHaveAttribute('aria-current', 'true');
      expect(await navigation.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    }

    await expect(dialog.locator('article h3')).toHaveText(selectedHistory.titles[locale]);
    await expect(dialog.locator('article time')).toHaveAttribute('datetime', selectedHistory.date);
    await expect(dialog.locator('.markdown-prose')).not.toBeEmpty();
    expect([...requested]).toEqual([chunk(latest.id), chunk(selectedHistory.id)]);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
});

test('the narrow history picker scrolls, restores focus and closes when widened', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/en/');
  await openChangelog(page, true);
  const dialog = dialogFor(page);
  const picker = dialog.getByRole('combobox');
  const choices = dialog.getByRole('listbox');
  await picker.press('Enter');
  await expect(choices.getByRole('option', { selected: true })).toHaveAttribute(
    'data-value',
    latest.id
  );
  await page.keyboard.press('End');
  const scrollArea = choices.locator('[data-select-viewport]');
  await expect.poll(() => scrollArea.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(
    await choices
      .getByRole('option')
      .evaluateAll((options) =>
        options.every((option) => option.scrollWidth <= option.clientWidth + 1)
      )
  ).toBe(true);
  await page.keyboard.press('Enter');
  const oldest = entries.at(-1)!;
  await expect(dialog.locator('article')).toHaveAttribute('data-changelog-id', oldest.id);
  await expect(picker).toBeFocused();

  await picker.press('Enter');
  await expect(choices).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(choices).toBeHidden();
  await expect(dialog).toBeVisible();
  await expect(picker).toBeFocused();

  await page.setViewportSize({ width: 767, height: 700 });
  await picker.press('Enter');
  await expect(choices).toBeVisible();
  await page.setViewportSize({ width: 768, height: 700 });
  await expect(dialog.locator('.changelog-picker')).toHaveCount(0);
  await expect(choices).toHaveCount(0);
  await expect(dialog.getByRole('navigation').locator('[aria-current="true"]')).toHaveAttribute(
    'data-changelog-id',
    oldest.id
  );
  await page.setViewportSize({ width: 767, height: 700 });
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('inherits light, dark and system theme tokens inside the dialog', async ({
  page,
  isMobile
}) => {
  await page.goto('/');
  let darkBackground: string | undefined;
  let lightBackground: string | undefined;
  for (const preference of ['dark', 'light', 'system'] as const) {
    await page.evaluate((value) => localStorage.setItem('hsr-database-theme', value), preference);
    await page.emulateMedia({ colorScheme: 'light' });
    await page.reload();
    await expect(page.locator('html')).toHaveClass(preference === 'dark' ? 'dark' : 'light');
    await openChangelog(page, isMobile);
    const dialog = dialogFor(page);
    await expect(dialog.locator('.markdown-prose')).not.toBeEmpty();
    const picker = dialog.getByRole('combobox');
    if (await picker.isVisible()) {
      await picker.click();
      await expect(dialog.getByRole('listbox')).toHaveCSS(
        'color-scheme',
        preference === 'dark' ? 'dark' : 'light'
      );
      await page.keyboard.press('Escape');
    }
    const background = await dialog.evaluate(
      (element) => getComputedStyle(element).backgroundColor
    );
    if (preference === 'dark') darkBackground = background;
    if (preference === 'light') lightBackground = background;
    if (preference === 'system') {
      expect(darkBackground).not.toBe(lightBackground);
      expect(background).toBe(lightBackground);
      await page.emulateMedia({ colorScheme: 'dark' });
      await expect(dialog).toHaveCSS('background-color', darkBackground!);
    }
    await page.keyboard.press('Escape');
  }
});
