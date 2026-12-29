import { expect, test, type Page } from '@playwright/test';
import { readGameLabels } from '../helpers/game-labels';

async function expectGoalsAtEnd(page: Page) {
  const detail = page.locator('.endgame-main-content');
  const goals = detail.locator('[data-endgame-challenge-objectives]');
  await expect(goals).toHaveCount(1);
  await expect(detail.locator(':scope > :last-child')).toHaveAttribute(
    'data-endgame-challenge-objectives',
    ''
  );
  const enemies = detail.locator('[data-endgame-enemy-card]');
  await expect(enemies.last()).toBeAttached();
  expect(
    await enemies.last().evaluate((enemy) => {
      const goals = enemy.closest('.endgame-main-content')!.lastElementChild!;
      return Boolean(enemy.compareDocumentPosition(goals) & Node.DOCUMENT_POSITION_FOLLOWING);
    })
  ).toBe(true);
  return goals;
}

for (const locale of ['zh-CN', 'en'] as const) {
  test(`Knight clear objectives precede the three stars (${locale})`, async ({
    page,
    isMobile
  }) => {
    const prefix = locale === 'en' ? '/en' : '';
    const labels = readGameLabels(locale).terms;
    if (!isMobile) await page.setViewportSize({ width: 1600, height: 950 });
    await page.goto(`${prefix}/endgame/aa/12/?encounter=1201%3Apreliminary`);
    const goals = await expectGoalsAtEnd(page);
    const lists = goals.locator('[data-endgame-objective-list]');
    await expect(lists).toHaveCount(2);
    await expect(lists.nth(0)).toHaveAttribute('data-endgame-objective-list', 'clear');
    await expect(lists.nth(1)).toHaveAttribute('data-endgame-objective-list', 'stars');
    await expect(goals.getByRole('heading', { level: 3 })).toHaveText([
      labels.clearTarget,
      labels.starTarget
    ]);
    const flag = lists
      .nth(0)
      .locator('[data-endgame-objective="BattleTargetConfig:3003"] svg.lucide-flag');
    await expect(flag).toBeVisible();
    await expect(flag).toHaveCSS('width', '16px');
    await expect(flag).toHaveCSS('height', '16px');
    await expect(lists.nth(0).getByRole('listitem')).toHaveCount(1);
    const stars = lists.nth(1).getByRole('listitem');
    await expect(stars).toHaveCount(3);
    for (const [index, id] of [3001, 3002, 3000].entries()) {
      const star = stars.nth(index);
      await expect(star).toHaveAttribute('data-endgame-objective', `BattleTargetConfig:${id}`);
      await expect(star.locator('svg.lucide-star')).toHaveCSS('fill', 'none');
    }
    expect(
      await lists
        .nth(1)
        .evaluate((list) => getComputedStyle(list).gridTemplateColumns.split(' ').length)
    ).toBe(isMobile ? 1 : 3);
    const card = goals.locator('[data-slot="card"]');
    await expect(card).toHaveCSS(
      'border-left-width',
      await card.evaluate((node) => getComputedStyle(node).borderTopWidth)
    );
    await expect(card).toHaveCSS(
      'border-left-color',
      await card.evaluate((node) => getComputedStyle(node).borderTopColor)
    );

    for (const [variant, ids] of [
      ['normal', [3003, 3004, 3005]],
      ['hard', [3007]]
    ] as const) {
      await page.goto(`${prefix}/endgame/aa/12/?encounter=1204%3A${variant}`);
      await expect(lists).toHaveCount(1);
      await expect(lists.first()).toHaveAttribute('data-endgame-objective-list', 'main');
      const goals = lists.first().getByRole('listitem');
      await expect(goals).toHaveCount(ids.length);
      for (const [index, id] of ids.entries()) {
        await expect(goals.nth(index)).toHaveAttribute(
          'data-endgame-objective',
          `BattleTargetConfig:${id}`
        );
        await expect(goals.nth(index).locator('svg.lucide-star')).toBeVisible();
      }
    }
  });
}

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
      const goals = await expectGoalsAtEnd(page);
      const heading = goals.getByRole('heading', { level: 2 });
      await expect(heading).toHaveText(labels.challengeGoal);
      await expect(heading).toHaveCSS(
        'color',
        await page
          .locator('.endgame-season-hero h1')
          .evaluate((heading) => getComputedStyle(heading).color)
      );
      const card = goals.locator('[data-slot="card"]');
      const side = await card.evaluate((card) => {
        const style = getComputedStyle(card);
        return [style.borderTopWidth, style.borderTopColor];
      });
      await expect(card).toHaveCSS('border-left-width', side[0]);
      await expect(card).toHaveCSS('border-left-color', side[1]);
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
      for (const [kind, icon, count] of [
        ['main', 'star', 3],
        ['stars', 'star', 3],
        ['clear', 'flag', 1],
        ['prismatic', 'star', 1]
      ] as const) {
        const icons = list(kind).locator('svg');
        await expect(icons).toHaveCount(count);
        for (const svg of await icons.all()) {
          await expect(svg).toHaveClass(new RegExp(`\\blucide-${icon}\\b`));
          await expect(svg).toHaveAttribute('aria-hidden', 'true');
          await expect(svg).toHaveCSS('fill', 'none');
          await expect(svg).toHaveCSS('width', '16px');
          await expect(svg).toHaveCSS('height', '16px');
        }
      }
      for (const kind of ['main', 'stars']) {
        expect(
          await list(kind).evaluate(
            (list) => getComputedStyle(list).gridTemplateColumns.split(' ').length
          )
        ).toBe(isMobile ? 1 : 3);
      }
      const layout = await list('main')
        .getByRole('listitem')
        .first()
        .evaluate((row, locale) => {
          const paragraph = row.querySelector('p')!;
          const icon = row.querySelector('svg')!.getBoundingClientRect();
          const text = row.querySelector('.game-text')!;
          const sample = document.createTextNode(
            (locale === 'zh-CN'
              ? '用于验证换行的长目标文案'
              : 'A long objective for checking line wraps '
            ).repeat(12)
          );
          text.prepend(sample);
          const range = document.createRange();
          range.selectNode(sample);
          const lines = Array.from(range.getClientRects());
          const textLeft = text.getBoundingClientRect().left;
          const lineCenter =
            paragraph.getBoundingClientRect().top +
            Number.parseFloat(getComputedStyle(paragraph).lineHeight) / 2;
          const result = {
            lines: lines.filter(({ width }) => width > 0).map(({ left }) => left - textLeft),
            gap: textLeft - icon.right,
            centerDelta: Math.abs(icon.top + icon.height / 2 - lineCenter),
            overflow: paragraph.scrollWidth - paragraph.clientWidth
          };
          sample.remove();
          return result;
        }, locale);
      expect(layout.lines.length).toBeGreaterThan(1);
      expect(layout.lines.every((offset) => Math.abs(offset) <= 1)).toBe(true);
      expect(layout.gap).toBeGreaterThan(0);
      expect(layout.centerDelta).toBeLessThanOrEqual(1);
      expect(layout.overflow).toBeLessThanOrEqual(1);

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
      await expectGoalsAtEnd(page);

      for (const route of [
        'moc/1037/?encounter=5612',
        'as/3023/?encounter=30234',
        'aa/12/?encounter=1204%3Ahard'
      ]) {
        await page.goto(`${prefix}/endgame/${route}`);
        await expectGoalsAtEnd(page);
      }
      const detail = page.locator('[data-aa-stage-detail]');
      await expect(
        goals.locator('[data-endgame-objective="BattleTargetConfig:3007"] svg.lucide-star')
      ).toBeVisible();
      await expect(goals.locator('[data-endgame-objective]')).toHaveCount(1);
      const sections = await detail
        .locator(':scope > section, :scope > [data-aa-waves]')
        .evaluateAll((sections) =>
          sections.map(
            (section) =>
              section.getAttribute('data-endgame-mechanics') ??
              (section.hasAttribute('data-aa-waves') ? 'waves' : null)
          )
        );
      expect(sections).toEqual(['chess-traits', 'judgment-quadrant', 'waves']);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      ).toBeLessThanOrEqual(1);
    });
  }
}
