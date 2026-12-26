import { expect, test } from '@playwright/test';
import enka from '../fixtures/enka/compatibility-control-b.sanitized.json';

for (const prefix of ['', '/en']) {
  test(`eight Enka builds use the browser Worker (${prefix || 'zh-CN'})`, async ({
    page,
    context
  }, info) => {
    let calls = 0;
    const references = new Set<string>();
    const failures: string[] = [];
    page.on('pageerror', (error) => failures.push(error.message));
    context.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/generated/player/')) references.add(path);
    });
    await page.route('**/api/player/**', async (route) => {
      calls++;
      await route.fulfill({ json: enka, headers: { 'X-HSR-Player-Format': 'enka-v1' } });
    });
    const started = Date.now();
    const worker = page.waitForEvent('worker', {
      predicate: (value) => value.url().includes('player-compute.worker')
    });
    await page.goto(`${prefix}/player/?uid=${enka.uid}`);
    const links = page.locator('.player-characters a.entity-overview-card');
    await worker;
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
      await page.locator('.player-context-notice a').click();
      await expect(links).toHaveCount(8);
    }
    expect(references.size).toBe(2);
    expect(calls).toBe(1);
    expect(failures).toEqual([]);
  });
}
