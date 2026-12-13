// Local, production-only verification. Optional screenshots stay outside the report.
import { chromium } from '@playwright/test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { format } from 'prettier';
const baseURL = 'http://127.0.0.1:' + Number(process.env.HSR_PREVIEW_PORT ?? 15174);
const browser = await chromium.launch({
  args: [
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--disable-background-networking'
  ]
});
const report = { chromium: browser.version(), visits: [] };
try {
  for (const width of [1440, 390]) {
    for (const [key, path] of Object.entries({
      enemy: '/enemies/8002010/#occurrences',
      overview: '/endgame/?q=金血',
      search: '/search/?q=金血',
      secondWave: '/enemies/4064010/?mode=moc#occurrences',
      english: '/en/enemies/1004026/?monster=100402601#occurrences',
      englishSearch: '/en/search/?q=8002010&mode=moc',
      englishOverview: '/en/endgame/?q=8002010&mode=moc'
    })) {
      const page = await browser.newPage({
        baseURL,
        viewport: { width, height: width === 390 ? 844 : 900 },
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
      const res = await page.goto(path);
      assert.deepEqual(
        await res.body(),
        readFileSync('build' + new URL(path, baseURL).pathname + 'index.html')
      );
      const root = page.locator('[data-occurrence-results]');
      const nodes = root.locator('[data-occurrence-node]');
      const cards = root.locator('[data-endgame-enemy-card]');
      await nodes.first().waitFor();
      await root.evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await page.evaluate(() => scrollBy(0, -120));
      await page.waitForLoadState('networkidle');
      const initial = {
        nodes: await nodes.count(),
        cards: await cards.count(),
        requests: requests.length
      };
      const overflow = await root.evaluate((el) =>
        Math.max(el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - innerWidth)
      );
      assert(overflow <= 1, path);
      if (path.includes('/enemies/'))
        assert(requests.length === 1 && requests[0].includes('enemy-occurrences'));
      if (process.env.FILTER_SHOTS)
        await page.screenshot({
          path: process.env.FILTER_SHOTS + '/' + key + '-' + width + '.png'
        });
      const item = { path, width, initial, overflow };
      const more = root.locator('.search-result-window button');
      if (await more.count()) {
        await more.press('Enter');
        await nodes.nth(10).waitFor();
        item.appended = {
          nodes: await nodes.count(),
          cards: await cards.count(),
          focus: await nodes
            .nth(10)
            .locator('h3 a')
            .evaluate((el) => el === document.activeElement)
        };
        assert(item.appended.focus);
      }
      const toggled = path.includes('mode=moc') ? 'all' : 'moc';
      const option = root.locator('[data-filter-value="' + toggled + '"]');
      await option.click();
      await page.waitForURL((url) =>
        toggled === 'all' ? !url.searchParams.has('mode') : url.searchParams.get('mode') === 'moc'
      );
      await page.waitForLoadState('networkidle');
      item.filterRequests = requests.length - initial.requests;
      assert.equal(item.filterRequests, 0);
      assert((await nodes.count()) <= 10);
      report.visits.push(item);
      await page.close();
    }
  }
  // An evicted failed shard exposes accidental re-expansion even when successful
  // requests would be served silently from the service promise cache.
  report.retries = [];
  for (const route of ['search', 'endgame']) {
    const page = await browser.newPage({ baseURL, reducedMotion: 'reduce' });
    await page.addInitScript(() =>
      localStorage.setItem(
        'hsrarchive:changelog-dismissed-date',
        new Date().toLocaleDateString('sv-SE')
      )
    );
    let attempts = 0;
    await page.route('**/endgame-occurrences/4064010', (r) =>
      ++attempts === 1 ? r.fulfill({ status: 503 }) : r.continue()
    );
    await page.goto('/' + route + '/?q=金血');
    const partial = page.locator(
      route === 'search' ? '.search-data-unavailable' : 'main [data-slot="alert"]'
    );
    await partial.first().waitFor();
    const area = page.locator('[data-occurrence-results]');
    await area.locator('[data-filter-value="moc"]').click();
    await page.waitForURL((url) => url.searchParams.get('mode') === 'moc');
    await page.waitForLoadState('networkidle');
    assert.equal(attempts, 1);
    assert(await partial.first().isVisible());
    await page
      .locator(route === 'search' ? '#search-page-query' : '#endgame-search-query')
      .press('Enter');
    await area.locator('[data-monster-id="4064010"]').first().waitFor();
    assert.equal(attempts, 2);
    assert.equal(await partial.count(), 0);
    report.retries.push({ route, afterFilter: 1, afterSubmit: attempts });
    await page.close();
  }
  process.stdout.write(await format(JSON.stringify(report), { parser: 'json', printWidth: 100 }));
} finally {
  await browser.close();
}
