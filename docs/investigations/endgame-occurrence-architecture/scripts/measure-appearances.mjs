// Run against a local preview of the production output. No remote resources required.
import { chromium } from '@playwright/test';
import { format } from 'prettier';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const browser = await chromium.launch({
  args: [
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--disable-background-networking'
  ]
});
const baseURL = 'http://127.0.0.1:' + Number(process.env.HSR_PREVIEW_PORT ?? 15173);
const result = { chromium: browser.version(), visits: [] };
try {
  for (const path of [
    '/enemies/1002013/',
    '/enemies/1002015/?monster=100201502',
    '/enemies/1002020/',
    '/enemies/2023020/?mode=aa',
    '/enemies/1004026/',
    '/enemies/1004026/?monster=100402601',
    '/enemies/8002010/',
    '/en/enemies/8002010/',
    '/enemies/1002011/',
    '/enemies/1002040/'
  ]) {
    const page = await browser.newPage({
      baseURL,
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce'
    });
    await page.addInitScript(() =>
      localStorage.setItem(
        'hsrarchive:changelog-dismissed-date',
        new Date().toLocaleDateString('sv-SE')
      )
    );
    const requests = [];
    page.on('request', (r) => {
      const p = new URL(r.url()).pathname;
      if (p.includes('-occurrences/') || p.endsWith('/search.json')) requests.push(p);
    });
    const wrongLocale = path.includes('1002011');
    if (wrongLocale) {
      await page.route(
        '**/enemy-occurrences/1002011*',
        async (route) => {
          const original = await route.fetch();
          await route.fulfill({ json: { ...(await original.json()), locale: 'en' } });
        },
        { times: 1 }
      );
    }
    const response = await page.goto(path);
    assert.deepEqual(
      await response.body(),
      readFileSync('build' + new URL(path, baseURL).pathname + 'index.html')
    );
    await page.locator('[data-app-ready="true"]').waitFor({ state: 'attached' });
    await page.waitForLoadState('networkidle');
    const initial = requests.length;
    const area = page.locator('#occurrences');
    const visible = await area.count();
    const cards = area.locator('[data-endgame-enemy-card]');
    if (visible) {
      await page.locator('.section-nav a[href="#occurrences"]').click();
      if (wrongLocale) {
        await area.locator('[data-occurrence-retry]').press('Enter');
      }
      await cards.first().waitFor();
    }
    const sample = {
      path,
      initial,
      shown: await cards.count(),
      bodies: await page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .filter((e) => e.name.includes('/enemy-occurrences/'))
          .map((e) => ({
            encoded: e.encodedBodySize,
            decoded: e.decodedBodySize,
            transfer: e.transferSize
          }))
      )
    };
    if (path.includes('2023020')) {
      for (const difficulty of ['normal', 'hard']) {
        await area
          .locator('a[href="/endgame/aa/4/?encounter=404%3A' + difficulty + '"]')
          .first()
          .waitFor();
      }
      sample.aaLinks = true;
    }
    const next = {
      '/enemies/1004026/?monster=100402601': '100402602',
      '/enemies/1002020/': '100202022',
      '/enemies/1002015/?monster=100201502': '100201501'
    }[path];
    if (next) {
      await page.locator('[data-monster-trigger]').click();
      await page.getByRole('dialog').getByRole('combobox').fill(next);
      await page.locator('[data-monster-option="' + next + '"]').click();
      if (next === '100201501') {
        await area.waitFor({ state: 'detached' });
        assert.equal(await page.locator('.section-nav a[href="#occurrences"]').count(), 0);
      } else {
        await area
          .locator('[data-monster-id="' + next + '"]')
          .first()
          .waitFor();
      }
      sample.switched = next;
      sample.afterSwitch = await cards.count();
    }
    if (wrongLocale) sample.rejectedWrongLocale = true;
    assert.equal(requests.length, visible + Number(wrongLocale));
    assert(requests.every((p) => p.includes('/enemy-occurrences/')));
    result.visits.push({ ...sample, requests });
    await page.close();
  }
  process.stdout.write(await format(JSON.stringify(result), { parser: 'json', printWidth: 100 }));
} finally {
  await browser.close();
}
