import assert from 'node:assert/strict';
import { chromium, devices } from '@playwright/test';

const origin = new URL(process.argv[2]).origin;
assert.match(origin, /^https:\/\//, 'Use the HTTPS Cloudflare preview origin');
const uid = process.env.HSR_PLAYER_ACCEPTANCE_UID;
assert.ok(
  uid && /^\d{1,20}$/.test(uid),
  'Set HSR_PLAYER_ACCEPTANCE_UID to an approved public Enka UID'
);
const browser = await chromium.launch();
try {
  for (const device of ['Desktop Chrome', 'Pixel 5'] as const) {
    for (const prefix of ['', '/en']) {
      const context = await browser.newContext(devices[device]);
      try {
        const page = await context.newPage();
        let apiRequests = 0;
        const referencePaths = new Set<string>();
        context.on('request', (request) => {
          const { pathname } = new URL(request.url());
          if (pathname === '/api/player/') apiRequests++;
          if (pathname.startsWith('/generated/player/')) referencePaths.add(pathname);
        });
        const route = new URL(`${prefix}/player/`, origin);
        route.searchParams.set('uid', uid);
        const start = performance.now();
        const worker = page.waitForEvent('worker', {
          predicate: (value) => value.url().includes('player-compute.worker'),
          timeout: 30_000
        });
        await page.goto(route.href);
        await worker;
        const links = page.locator('.player-characters a.entity-overview-card');
        await links.nth(7).waitFor({ state: 'attached', timeout: 30_000 });
        assert.equal(await links.count(), 8, 'Expected eight displayed characters');
        const overviewMs = Math.round(performance.now() - start);
        for (let index = 0; index < 8; index++) {
          await links.nth(index).click();
          const summary = page.locator('[data-player-algorithm-version="3"]');
          await summary.waitFor({ state: 'visible' });
          await summary.locator('[data-player-build-score]').waitFor({ state: 'visible' });
          assert.equal(await page.locator('[data-player-relic-piece-score]').count(), 6);
          await page.locator('a.back-link').click();
          await links.nth(7).waitFor({ state: 'attached' });
        }
        assert.equal(apiRequests, 1, 'Overview and detail should reuse the computed profile');
        assert.equal(referencePaths.size, 2, 'Expected the two content-addressed references');
        console.log(
          JSON.stringify({
            device,
            locale: prefix ? 'en' : 'zh-CN',
            characters: 8,
            overviewMs,
            apiRequests,
            referenceFiles: referencePaths.size
          })
        );
      } catch {
        throw new Error(
          `Player Preview browser acceptance failed (${device}, ${prefix || 'zh-CN'})`
        );
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}
