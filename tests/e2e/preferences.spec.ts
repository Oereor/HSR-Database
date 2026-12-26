import { expect, test } from '@playwright/test';
import { openSettings } from '../helpers/language';

for (const prefix of ['', '/en']) {
  test(
    'compact settings keep a single choice with pointer and keyboard ' + (prefix || 'zh-CN'),
    async ({ page, isMobile }) => {
      if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(prefix + '/');
      const trigger = await openSettings(page);
      const panel = page.locator('[data-settings-panel]');
      const themes = panel.locator('[data-theme-option]');
      const genders = panel.locator('[data-trailblazer-option]');
      const links = panel.getByRole('link');
      await expect(panel).toBeInViewport({ ratio: 0.99 });
      await panel.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map(({ finished }) => finished));
      });
      await expect(panel.getByRole('radio', { checked: true })).toHaveCount(2);
      await expect(panel.locator('a[aria-current=page]')).toHaveCount(1);
      const rows = [];
      for (const choices of [themes, links, genders]) {
        const rects = await choices.evaluateAll((items) =>
          items.map((item) => {
            const { x, y, right, height } = item.getBoundingClientRect();
            return { x, y, right, height, fits: item.scrollWidth <= item.clientWidth + 1 };
          })
        );
        expect(
          rects.every((item) => item.fits && Math.abs(item.y - rects[0].y) < 1 && item.height >= 30)
        ).toBe(true);
        rows.push(rects.at(-1)!.right);
      }
      expect(Math.max(...rows) - Math.min(...rows)).toBeLessThan(1);
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      for (const group of [themes, genders]) {
        const choice = group.last();
        await choice.click();
        await choice.click();
        await choice.press('Space');
        await choice.press('Enter');
        await expect(choice).toHaveAttribute('aria-checked', 'true');
        await expect(panel.getByRole('radio', { checked: true })).toHaveCount(2);
        await choice.press('ArrowLeft');
        const previous = group.nth((await group.count()) - 2);
        await expect(previous).toBeFocused();
        await expect(previous).toHaveCSS('outline-style', 'solid');
        await previous.press('Space');
        await expect(previous).toHaveAttribute('aria-checked', 'true');
        await expect(choice).toHaveAttribute('aria-checked', 'false');
      }
      for (const icon of await themes.all()) {
        await expect(icon).toHaveAccessibleName(/.+/);
        if (!isMobile) {
          await icon.hover();
          const label = (await icon.getAttribute('aria-label'))!;
          await expect(page.getByRole('tooltip', { name: label, exact: true })).toHaveText(label);
        }
      }
      await page.mouse.move(0, 0);
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(trigger).toBeFocused();
    }
  );
}

test('compact settings retain both preferences and the detail URL across locales', async ({
  page
}) => {
  const path = '/characters/1409/?enhanced=0#traces';
  await page.goto(path);
  await openSettings(page);
  const light = page.locator('[data-theme-option="light"]');
  const male = page.locator('[data-trailblazer-option="male"]');
  await light.click();
  await male.click();
  const english = page.locator('a[data-locale="en"]');
  await expect(english).toHaveAttribute('hreflang', 'en');
  await english.click();
  await expect(page).toHaveURL('/en' + path);
  await openSettings(page);
  await expect(light).toHaveAttribute('aria-checked', 'true');
  await expect(male).toHaveAttribute('aria-checked', 'true');
  await expect(english).toHaveAttribute('aria-current', 'page');
});
