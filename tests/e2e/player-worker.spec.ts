import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const enka = JSON.parse(
  readFileSync(
    new URL('../fixtures/enka/compatibility-control-b.sanitized.json', import.meta.url),
    'utf8'
  )
) as { uid: string; detailInfo: { uid: number } };
const secondUid = '100000002';
const secondPlayer = {
  ...enka,
  uid: secondUid,
  detailInfo: { ...enka.detailInfo, uid: Number(secondUid) }
};

for (const prefix of ['', '/en']) {
  test(`eight Enka builds use the browser Worker (${prefix || 'zh-CN'})`, async ({
    page,
    context
  }, info) => {
    test.setTimeout(120_000);
    let calls = 0;
    const references = new Map<string, number>();
    const failures: string[] = [];
    page.on('pageerror', (error) => failures.push(error.message));
    context.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/generated/player/'))
        references.set(path, (references.get(path) ?? 0) + 1);
    });
    await page.route('**/api/player/**', async (route) => {
      calls++;
      const uid = new URL(route.request().url()).searchParams.get('uid');
      await route.fulfill({
        json: uid === secondUid ? secondPlayer : enka,
        headers: { 'X-HSR-Player-Format': 'enka-v1' }
      });
    });
    const started = Date.now();
    const worker = page.waitForEvent('worker', {
      predicate: (value) => value.url().includes('player-compute.worker')
    });
    await page.goto(`${prefix}/player/?uid=${enka.uid}`);
    const links = page.locator('.player-characters a.entity-overview-card');
    await worker;
    const uidInput = page.locator('#player-uid-input');
    await expect(uidInput).toBeEditable();
    await expect(links).toHaveCount(8, { timeout: 30_000 });
    info.annotations.push({
      type: 'navigation-to-eight-builds-ms',
      description: String(Date.now() - started)
    });
    const hrefs = await links.evaluateAll((anchors) =>
      anchors.map((anchor) => anchor.getAttribute('href'))
    );
    for (const href of hrefs) {
      const hrefLink = links.and(page.locator(`a[href="${href}"]`));
      await hrefLink.click();
      await expect(page.locator('[data-player-algorithm-version="3"]')).toBeVisible();
      await expect(page.locator('[data-player-build-score]')).toBeVisible();
      await expect(page.locator('[data-player-relic-piece-score]')).toHaveCount(6);
      await page.locator('.player-detail-return a').click();
      await expect(links).toHaveCount(8);
    }
    expect(calls).toBe(1);
    await uidInput.fill(secondUid);
    await uidInput.press('Enter');
    await expect(links.and(page.locator(`a[href*="uid=${secondUid}"]`))).toHaveCount(8, {
      timeout: 30_000
    });
    expect(calls).toBe(2);
    expect([...references.values()]).toEqual([1, 1]);
    expect(failures).toEqual([]);
  });
}
