import { expect, test, type Page } from '@playwright/test';

async function expectNode(page: Page, path: string, slot: number, encounter: string) {
  await expect(page).toHaveURL(path);
  await expect(page.locator('[data-app-ready]')).toHaveAttribute('data-app-ready', 'true');
  const selected = page.locator('.endgame-local-nav a[aria-current="page"]');
  await expect(selected).toHaveAttribute('href', `?encounter=${encounter}#battle-${slot}`);
  const node = page.locator(`#battle-${slot}`);
  await expect(node.getByRole('heading', { level: 3 }).first()).toBeInViewport();
  await expect
    .poll(() =>
      node.evaluate((element) => {
        const top = element.getBoundingClientRect().top;
        const offset = Number.parseFloat(getComputedStyle(element).scrollMarginTop);
        const scroller = document.scrollingElement!;
        const maxScroll = scroller.scrollHeight - scroller.clientHeight;
        const wanted = Math.min(Math.max(top + scrollY - offset, 0), maxScroll);
        return Math.abs(scrollY - wanted);
      })
    )
    .toBeLessThanOrEqual(5);
}

async function selectEncounter(page: Page, id: string, hash = '') {
  const trigger = page.locator('.endgame-local-nav-trigger');
  if (await trigger.isVisible()) {
    await trigger.click();
    await page.locator(`[role="option"][data-value="${id}"]`).click();
  } else {
    await page.locator(`.endgame-local-nav a[href="?encounter=${id}${hash}"]`).click();
  }
}

for (const prefix of ['', '/en']) {
  test(`node anchors restore the selected encounter and history (${prefix || 'zh-CN'})`, async ({
    page
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const season = `${prefix}/endgame/moc/1037/`;
    const link = (id: string, slot: number) => `${season}?encounter=${id}#battle-${slot}`;
    await page.goto(link('5610', 2));
    await expectNode(page, link('5610', 2), 2, '5610');
    await selectEncounter(page, '5611', '#battle-2');
    await expectNode(page, link('5611', 2), 2, '5611');
    await page.goBack();
    await expectNode(page, link('5610', 2), 2, '5610');
    await page.goForward();
    await expectNode(page, link('5611', 2), 2, '5611');

    await page.goto(link('5612', 3));
    await expectNode(page, link('5612', 3), 3, '5612');
    await selectEncounter(page, '5611');
    await expect(page).toHaveURL(`${season}?encounter=5611`);
    await expect(page.locator('#battle-3')).toHaveCount(0);
    await page.goBack();
    await expectNode(page, link('5612', 3), 3, '5612');
    await page.goForward();
    await expect(page).toHaveURL(`${season}?encounter=5611`);
  });

  test(`enemy and global search links land at the real slot (${prefix || 'zh-CN'})`, async ({
    page
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const target = `${prefix}/endgame/moc/1036/?encounter=5512#battle-3`;
    for (const source of [
      `${prefix}/enemies/4064010/?mode=moc#occurrences`,
      `${prefix}/search/?q=4064010`
    ]) {
      await page.goto(source);
      const headingLink = page.locator('[data-occurrence-encounter="5512"] h3 a');
      await expect(headingLink).toHaveAttribute('href', target);
      await headingLink.click();
      await expectNode(page, target, 3, '5512');
    }

    await page.goto(`${prefix}/search/?q=4064010&mode=aa`);
    const aaTarget = `${prefix}/endgame/aa/3/?encounter=303%3Apreliminary`;
    const aa = page.locator('[data-occurrence-encounter="303:preliminary"] h3 a');
    await expect(aa).toHaveAttribute('href', aaTarget);
    await aa.click();
    await expect(page).toHaveURL(aaTarget);
    await expect(page.locator('[data-aa-stage-detail]')).toBeVisible();
    await expect(page.locator('[id^="battle-"]')).toHaveCount(0);
  });
}
