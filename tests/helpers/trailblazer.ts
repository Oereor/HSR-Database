import { expect, type Page } from '@playwright/test';

export async function selectTrailblazer(page: Page, nickname: string) {
  await expect(page.locator('.site-shell')).toHaveAttribute('data-app-ready', 'true');
  const control = page.locator('[data-settings-trigger]');
  const mobile = !(await control.isVisible());
  if (mobile) await page.locator('[data-slot="sidebar-trigger"]').click();
  await control.click();
  const panel = page.locator('[data-settings-panel]');
  await panel.getByRole('radio', { name: nickname, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  if (mobile) await page.keyboard.press('Escape');
}
