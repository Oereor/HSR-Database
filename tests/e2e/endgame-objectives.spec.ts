import { expect, test } from '@playwright/test';
import { readGameLabels } from '../helpers/game-labels';

for (const locale of ['zh-CN', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`encounter objectives follow difficulty and layout (${locale}, ${theme})`, async ({
      page,
      isMobile
    }) => {
      const prefix = locale === 'en' ? '/en' : '';
      const labels = readGameLabels(locale).terms;
      if (!isMobile) await page.setViewportSize({ width: 1600, height: 950 });
      await page.addInitScript((theme) => localStorage.setItem('hsr-database-theme', theme), theme);
      await page.goto(`${prefix}/endgame/pf/2028/?encounter=20284`);
      await expect(page.locator('[data-app-ready]')).toHaveAttribute('data-app-ready', 'true');
      await expect(page.locator('html')).toHaveClass(theme);
      const goals = page.locator('[data-endgame-challenge-objectives]');
      await expect(goals.getByRole('heading', { level: 2 })).toHaveText(labels.challengeGoal);
      await expect(
        goals.getByRole('heading', { name: labels.regularMode, exact: true })
      ).toBeVisible();
      await expect(
        goals.getByRole('heading', { name: labels.starwardMode, exact: true })
      ).toBeVisible();
      const list = (kind: string) => goals.locator(`[data-endgame-objective-list="${kind}"]`);
      await expect(list('main').getByRole('listitem')).toHaveText([/40000/, /50000/, /60000/]);
      await expect(list('stars').getByRole('listitem')).toHaveText([/60000/, /75000/, /90000/]);
      await expect(list('clear')).toContainText('45000');
      await expect(list('prismatic')).toContainText('99000');
      expect(
        await list('main').evaluate(
          (list) => getComputedStyle(list).gridTemplateColumns.split(' ').length
        )
      ).toBe(isMobile ? 1 : 3);
      const card = await goals.boundingBox();
      const node = await page.locator('[data-battle-slot="1"]').boundingBox();
      expect(card!.y + card!.height).toBeLessThanOrEqual(node!.y);

      const trigger = page.locator('.endgame-local-nav-trigger');
      if (isMobile) {
        await trigger.click();
        await page.locator('[role="option"][data-value="20283"]').click();
      } else {
        await page.locator('.endgame-local-nav a[href="?encounter=20283"]').click();
      }
      await expect(
        goals.getByRole('heading', { name: labels.starwardMode, exact: true })
      ).toHaveCount(0);
      await expect(list('main').getByRole('listitem')).toHaveCount(3);
      await expect(page.locator('[data-endgame-recommended-elements]')).toHaveCount(2);

      await page.goto(`${prefix}/endgame/aa/12/?encounter=1204%3Ahard`);
      const detail = page.locator('[data-aa-stage-detail]');
      await expect(
        detail.locator('[data-endgame-objective="BattleTargetConfig:3007"]')
      ).toBeVisible();
      await expect(detail.locator('[data-endgame-objective]')).toHaveCount(1);
      const sections = await detail
        .locator(':scope > section, :scope > [data-aa-waves]')
        .evaluateAll((sections) =>
          sections.map(
            (section) =>
              section.getAttribute('data-endgame-mechanics') ??
              (section.hasAttribute('data-aa-waves') ? 'waves' : 'objectives')
          )
        );
      expect(sections).toEqual(['chess-traits', 'judgment-quadrant', 'objectives', 'waves']);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      ).toBeLessThanOrEqual(1);
    });
  }
}
