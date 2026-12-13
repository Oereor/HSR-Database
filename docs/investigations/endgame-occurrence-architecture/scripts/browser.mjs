import { format } from 'prettier';
// Run from HSR-Database with the existing production preview bound to loopback.
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';

const baseURL = 'http://127.0.0.1:' + Number(process.env.HSR_PREVIEW_PORT ?? 15321);
const browser = await chromium.launch({
  executablePath: process.env.HSR_CHROMIUM,
  args: [
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--disable-background-networking'
  ]
});
const report = {
  chromium: browser.version(),
  viewport: [1440, 900],
  network: {},
  navigation: [],
  anchors: []
};
async function open() {
  const p = await browser.newPage({
    baseURL,
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce'
  });
  p.setDefaultTimeout(6000);
  await p.addInitScript(() => {
    const d = new Date();
    localStorage.setItem(
      'hsrarchive:changelog-dismissed-date',
      [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, '0'),
        String(d.getDate()).padStart(2, '0')
      ].join('-')
    );
    performance.setResourceTimingBufferSize(2000);
  });
  return p;
}
async function ready(p) {
  await p.locator('[data-app-ready="true"]').first().waitFor({ state: 'attached' });
}
const pathOf = (p) => p.url().slice(baseURL.length);
const digest = (data) => createHash('sha256').update(data).digest('hex');
async function visit(p, path) {
  const res = await p.goto(path);
  assert(res.ok());
  await ready(p);
  const file = 'build' + new URL(p.url()).pathname + 'index.html';
  const content = await res.body();
  assert.equal(digest(content), digest(readFileSync(file)), file);
  return content.toString();
}
async function network(p) {
  await p.waitForLoadState('networkidle');
  return p.evaluate(() => {
    const rows = [
      ...performance.getEntriesByType('navigation'),
      ...performance.getEntriesByType('resource')
    ];
    const out = {
      count: rows.length,
      transfer: 0,
      encoded: 0,
      decoded: 0,
      types: {},
      selected: []
    };
    for (const r of rows) {
      out.transfer += r.transferSize;
      out.encoded += r.encodedBodySize;
      out.decoded += r.decodedBodySize;
      out.types[r.initiatorType] = (out.types[r.initiatorType] ?? 0) + 1;
      const name = new URL(r.name).pathname;
      if (
        r.entryType === 'navigation' ||
        /search\.json|endgame-occurrences|__data\.json/.test(name)
      )
        out.selected.push({
          name,
          transfer: r.transferSize,
          encoded: r.encodedBodySize,
          decoded: r.decodedBodySize
        });
    }
    return out;
  });
}
const cards = '[data-endgame-enemy-card]';
async function submit(p, id, search = 'endgame') {
  const input = p.locator(search === 'endgame' ? '#endgame-search-query' : '#search-page-query');
  await input.fill(id);
  await input.press('Enter');
}
async function measure() {
  for (const prefix of ['', '/en']) {
    const p = await open();
    const path = prefix + '/enemies/1002015/';
    await visit(p, path);
    report.network[path] = await network(p);
    await p.close();
  }
  for (const search of ['endgame', 'search']) {
    const p = await open();
    const requests = [];
    p.on('request', (r) => {
      const path = new URL(r.url()).pathname;
      if (/search\.json|endgame-occurrences/.test(path)) requests.push(path);
    });
    const row = (report.network[search] = {});
    await visit(p, '/' + search + '/');
    row.before = await network(p);
    row.beforeFetch = requests.length;
    await submit(p, '1002020', search);
    await p.locator(cards).first().waitFor();
    row.first = await network(p);
    row.firstFetch = requests.length;
    row.cards = await p.locator(cards).count();
    await submit(p, '___no_matches___', search);
    await p.locator(cards).first().waitFor({ state: 'detached' });
    await submit(p, '1002020', search);
    await p.locator(cards).first().waitFor();
    row.repeat = await network(p);
    row.repeatFetch = requests.length;
    row.requests = requests;
    await p.close();
  }
  const p = await open();
  let attempts = 0;
  await p.route('**/endgame-occurrences/1002020', (route) =>
    ++attempts === 1 ? route.fulfill({ status: 503, body: '' }) : route.continue()
  );
  await visit(p, '/endgame/');
  await submit(p, '1002020');
  await p.locator('main [data-slot="alert"]').first().waitFor();
  await submit(p, '1002020');
  await p.locator(cards).first().waitFor();
  report.network.retry = { attempts, cards: await p.locator(cards).count() };
  console.log(JSON.stringify(report.network));
  await p.close();
}
async function language(p) {
  const trigger = p.locator('[data-language-select]');
  if (!(await trigger.isVisible())) await p.locator('[data-slot="sidebar-trigger"]').click();
  await trigger.click();
  await p.locator('[role="option"][data-locale="en"]').click();
  await p.waitForURL('**/en/**');
  await ready(p);
}
const rail = '.endgame-local-nav a';
const current = rail + '[aria-current="page"]';
const enc = (id) => '?encounter=' + encodeURIComponent(id);
async function state(p, expected, enemy = false) {
  await ready(p);
  const selector = enemy
    ? '[data-selected-monster="' + expected + '"]'
    : current + '[href="' + enc(expected) + '"]';
  await p.locator(selector).first().waitFor({ state: 'attached' });
  await p.waitForTimeout(150);
  return {
    path: pathOf(p),
    selected: enemy
      ? await p.locator('[data-selected-monster]').first().getAttribute('data-selected-monster')
      : await p.locator(current).first().getAttribute('href'),
    y: await p.evaluate(() => scrollY)
  };
}
async function nav() {
  const p = await open();
  for (const [period, id, def] of [
    ['moc/1034', '5301', '5312'],
    ['pf/2025', '20251', '20254'],
    ['as/3020', '30201', '30204'],
    ['aa/8', '804:hard', '804:normal']
  ]) {
    const path = '/endgame/' + period + '/';
    const html = await visit(p, path + enc(id));
    const row = {
      period,
      static: html.match(/href="(\?encounter=[^"]+)" aria-current="page"/)?.[1]
    };
    assert.equal(row.static, enc(def));
    row.hydrated = await state(p, id);
    await p.evaluate(() => window.scrollTo(0, 500));
    row.before = await state(p, id);
    await p.locator(rail + '[href="' + enc(def) + '"]').click();
    row.clicked = await state(p, def);
    await p.goBack();
    row.back = await state(p, id);
    await p.goForward();
    row.forward = await state(p, def);
    await p.goBack();
    await state(p, id);
    await p.reload();
    row.reload = await state(p, id);
    await language(p);
    row.en = await state(p, id);
    await visit(p, path + enc('unknown'));
    row.invalid = await state(p, def);
    await visit(p, path + enc(id) + '&encounter=' + encodeURIComponent(def));
    row.duplicate = await state(p, id);
    report.navigation.push(row);
    console.log(row);
  }
  const path = '/enemies/1002015/';
  const id = '100201506',
    def = '1002015';
  const html = await visit(p, path + '?keep=1&monster=' + id + '#monsters');
  const row = (report.enemy = { static: html.match(/data-selected-monster="(\d+)"/)?.[1] });
  row.hydrated = await state(p, id, true);
  await p.locator('[data-monster-trigger]').click();
  await p.getByRole('dialog').getByRole('combobox').fill(def);
  await p.locator('[data-monster-option="' + def + '"]').click();
  row.clicked = await state(p, def, true);
  await p.waitForTimeout(600);
  row.settled = await state(p, def, true);
  await p.goBack();
  row.back = await state(p, id, true);
  await p.goForward();
  row.forward = await state(p, def, true);
  await p.goBack();
  await state(p, id, true);
  await p.reload();
  row.reload = await state(p, id, true);
  await language(p);
  row.en = await state(p, id, true);
  for (const [key, query] of [
    ['invalid', '100204004'],
    ['duplicate', id + '&monster=100201501']
  ]) {
    await visit(p, path + '?monster=' + query);
    row[key] = await state(p, def, true);
  }
  console.log(row);
  for (const width of [1440, 390]) {
    await p.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const id of ['30204', '30201']) {
      await visit(p, '/endgame/as/3020/' + enc(id) + '#battle-2');
      await state(p, id);
      await p.waitForLoadState('networkidle');
      report.anchors.push(
        await p.evaluate(() => {
          const b = document.querySelector('#battle-2'),
            n = document.querySelector('.endgame-mode-switcher');
          return {
            width: innerWidth,
            path: location.pathname + location.search + location.hash,
            scrollY,
            battleTop: b.getBoundingClientRect().top,
            margin: getComputedStyle(b).scrollMarginTop,
            stickyBottom: n.getBoundingClientRect().bottom
          };
        })
      );
    }
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await visit(p, '/endgame/?q=1002020');
  const hit = p
    .locator('[data-occurrence-node] h3 a[href="/endgame/moc/1035/?encounter=5403"]')
    .first();
  async function revealHit() {
    const area = p.locator('[data-occurrence-results]');
    await area.waitFor();
    const more = area.locator('.search-result-window button');
    while (!(await hit.count()) && (await more.count())) await more.click();
    await hit.waitFor();
  }
  await revealHit();
  await hit.click();
  const hop = (report.searchHop = { arrival: await state(p, '5403') });
  const matches = p.locator('[data-endgame-enemy-card][data-monster-id="1002020"]');
  hop.slots = await matches.evaluateAll((elements) =>
    elements.map((e) => e.closest('[data-battle-slot]')?.getAttribute('data-battle-slot'))
  );
  const link = matches.last().locator('[data-endgame-enemy-link]');
  await link.scrollIntoViewIfNeeded();
  hop.before = await state(p, '5403');
  await link.click();
  hop.enemy = await state(p, '1002020', true);
  await p.goBack();
  hop.back = await state(p, '5403');
  await p.goBack();
  await revealHit();
  hop.search = pathOf(p);
  console.log(hop, report.anchors);
  await p.close();
}
try {
  await measure();
  await nav();
  writeFileSync(
    new URL('../evidence/browser.json', import.meta.url),
    await format(JSON.stringify(report), { parser: 'json', printWidth: 100 })
  );
} finally {
  await browser.close();
}
