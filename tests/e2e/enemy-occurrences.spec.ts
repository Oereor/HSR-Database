import { expect, test, type Page } from '@playwright/test';
import type { EnemyOccurrenceShard } from '../../src/lib/domain/enemy-occurrences';
import { nodeKey } from './occurrence-support';
import { switchLanguage } from '../helpers/language';

const section = '#occurrences';
const nav = '.section-nav a[href="#occurrences"]';
const node = '[data-occurrence-node]';
const card = '[data-endgame-enemy-card]';
const direct = '[data-occurrence-kind="direct"]';
const summoned = '[data-occurrence-kind="summoned"]';
const endpoint = (template: string, locale = 'zh-CN') =>
  `/generated/${locale}/enemy-occurrences/${template}`;

function trackLoads(page: Page) {
  const requests: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (/\/(?:enemy-occurrences|endgame-occurrences)\/|\/search\.json$/.test(pathname))
      requests.push(pathname);
  });
  return requests;
}

async function select(page: Page, id: string) {
  await page.locator('[data-monster-trigger]').click();
  await page.getByRole('dialog').getByRole('combobox').fill(id);
  await page.locator(`[data-monster-option="${id}"]`).click();
  await expect(page.locator('[data-selected-monster]')).toHaveAttribute(
    'data-selected-monster',
    id
  );
}

async function expectOnly(page: Page, id: string) {
  const area = page.locator(section);
  await expect(area).toHaveAttribute('data-occurrence-monster', id);
  await expect(area.locator(card).first()).toBeVisible();
  await expect(area.locator(`${card}:not([data-monster-id="${id}"])`)).toHaveCount(0);
  await expect(area.locator(`${card} a, [data-endgame-summon-trigger]`)).toHaveCount(0);
}

test('AS appears for the exact variant only, reuses its shard and follows history', async ({
  page
}) => {
  const loads = trackLoads(page);
  const base = '/enemies/1004026/';
  for (const path of [
    '/enemies/1002013/',
    // The default has a long history but the URL-selected variant must not fetch it.
    '/enemies/8002010/?monster=800201001',
    base + '?monster=1002040',
    base
  ]) {
    await page.goto(path + '#occurrences');
    await expect(page.locator('[data-app-ready="true"]')).toBeAttached();
    await expect(page.locator(`${section}, ${nav}`)).toHaveCount(0);
  }
  expect(loads).toEqual([]);
  await select(page, '100402601');
  await expectOnly(page, '100402601');
  const area = page.locator(section);
  await expect(area.locator('[data-occurrence-mode]:not([data-occurrence-mode="as"])')).toHaveCount(
    0
  );
  const first = area.locator(node).first();
  await expect(first.locator('[data-occurrence-segment="mode"]')).toBeVisible();
  await expect(first.locator('[data-occurrence-segment="encounter"]')).toHaveText(/01$/);
  const position = first.locator('[data-occurrence-position]').first();
  await expect(position.locator(direct).first()).toBeVisible();
  await expect(position.locator(summoned).first()).toBeVisible();
  await expect(position.locator('[data-occurrence-host] p').last()).toContainText(/\S/);
  await area.locator('[data-filter-value="as"]').click();
  await expect(first.locator('[data-occurrence-segment="mode"]')).toHaveCount(0);
  await select(page, '100402602');
  await expectOnly(page, '100402602');
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get('mode') === 'as' &&
      url.searchParams.get('monster') === '100402602' &&
      url.hash === '#occurrences'
  );
  await select(page, '1004026');
  await expect(page.locator(`${section}, ${nav}`)).toHaveCount(0);
  await page.goBack();
  await expectOnly(page, '100402602');
  await page.goForward();
  await expect(page.locator(`${section}, ${nav}`)).toHaveCount(0);
  expect(loads).toEqual([endpoint('1004026')]);
  await page.goto(base + '?monster=100402601#occurrences');
  await expectOnly(page, '100402601');
  await expect(area.locator('.section-heading-shared h2')).toBeInViewport();
  await expect(page.locator(nav)).toHaveAttribute('aria-current', 'location');
  await page.reload();
  await expectOnly(page, '100402601');
});

test('loads on approach, adds whole nodes, resets on filtering and never requests search data', async ({
  page
}) => {
  const loads = trackLoads(page);
  const id = '8002010';
  await page.goto(`/enemies/${id}/`);
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached();
  const area = page.locator(section);
  await expect(area).not.toBeInViewport();
  await expect(area.locator(card)).toHaveCount(0);
  expect(loads).toEqual([]);
  const response = page.waitForResponse((r) => new URL(r.url()).pathname === endpoint(id));
  await area.scrollIntoViewIfNeeded();
  const shard = (await (await response).json()) as EnemyOccurrenceShard;
  await expectOnly(page, id);
  const rows = shard.variants[id];
  const nodes = area.locator(node);
  await expect(area.locator(summoned)).toHaveCount(0);
  await expect(nodes).toHaveCount(10);
  await area.locator('.search-result-window button').press('Enter');
  await expect(nodes).toHaveCount(20);
  await expect(nodes.nth(10).locator('h3 a')).toBeFocused();
  const counts = await nodes.evaluateAll((elements) =>
    elements.map((el) => ({
      key: el.getAttribute('data-occurrence-node'),
      cards: el.querySelectorAll('[data-endgame-enemy-card]').length
    }))
  );
  expect(new Set(counts.map((entry) => entry.key)).size).toBe(counts.length);
  for (const { key, cards } of counts) {
    const matching = rows.filter((row) => nodeKey(row) === key);
    expect(matching.length).toBeGreaterThan(0);
    expect(cards).toBe(matching.length);
  }
  expect(await area.locator(card).count()).toBeLessThan(rows.length);
  await area.locator('[data-filter-value="pf"]').click();
  await expect(nodes).toHaveCount(10);
  await expect(area.locator('[data-occurrence-mode="pf"]')).toHaveCount(10);
  expect(loads).toEqual([endpoint(id)]);
});

test('retries a failed summon-only load and keeps target stats separate from the host', async ({
  page
}) => {
  const id = '1002011';
  const loads = trackLoads(page);
  await page.route('**' + endpoint(id) + '*', (route) => route.fulfill({ status: 503 }), {
    times: 1
  });
  await page.goto(`/enemies/${id}/`);
  await expect(page.locator('[data-app-ready="true"]')).toBeAttached();
  await page.locator(nav).press('Enter');
  const area = page.locator(section);
  const retry = area.locator('[data-occurrence-retry]');
  await expect(retry).toBeVisible();
  const success = page.waitForResponse((r) => r.ok() && new URL(r.url()).pathname === endpoint(id));
  await retry.press('Enter');
  const shard = (await (await success).json()) as EnemyOccurrenceShard;
  await expectOnly(page, id);
  await expect(area.locator(direct)).toHaveCount(0);
  const item = area.locator(summoned).first();
  const host = await item.getAttribute('data-occurrence-host');
  const key = await area.locator(node).first().getAttribute('data-occurrence-node');
  const row = shard.variants[id].find(
    (r) => r.kind === 'summoned' && String(r.host.monsterId) === host && nodeKey(r) === key
  );
  if (row?.kind !== 'summoned') throw new Error('No matching host in the occurrence shard');
  await expect(item.locator('p')).toContainText([row.host.name]);
  await expect(item.locator(card)).toHaveAttribute('data-endgame-enemy-level', String(row.level));
  await expect(item.locator('[data-endgame-speed]')).toHaveText(row.occurrence.speed.rounded);
  expect(loads).toEqual([endpoint(id), endpoint(id)]);
});

test('a late response cannot restore old cards after a variant change', async ({ page }) => {
  const template = '1002015';
  const loads = trackLoads(page);
  const gate = Promise.withResolvers<void>();
  await page.route('**' + endpoint(template) + '*', async (route) => {
    await gate.promise;
    await route.continue();
  });
  const started = page.waitForRequest((r) => new URL(r.url()).pathname === endpoint(template));
  await page.goto('/enemies/1002015/?monster=100201502#occurrences');
  await started;
  const finished = page.waitForResponse((r) => new URL(r.url()).pathname === endpoint(template));
  await select(page, '100201503');
  gate.resolve();
  await finished;
  await expectOnly(page, '100201503');
  expect(loads).toEqual([endpoint(template)]);
});

test('occurrences preserve keyboard phase HP and localized AA encounter links', async ({
  page
}) => {
  const id = '403501001';
  const path = `/enemies/4035010/?monster=${id}&mode=aa#occurrences`;
  const loads = trackLoads(page);
  await page.goto(path);
  await expectOnly(page, id);
  const area = page.locator(section);
  const encounter = '/endgame/aa/9/?encounter=904%3Anormal';
  await expect(area.locator(`a[href="${encounter}"]`)).toBeVisible();
  const trigger = area.locator('[data-endgame-hp-trigger]').first();
  await trigger.press('Space');
  await expect(page.locator('[data-endgame-hp-popover]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await switchLanguage(page, 'en', '/en' + path);
  await expectOnly(page, id);
  expect(loads).toEqual([endpoint('4035010'), endpoint('4035010', 'en')]);
  expect(
    await area.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth + 1 &&
        document.documentElement.scrollWidth <= innerWidth + 1
    )
  ).toBe(true);
  await area.locator(`a[href="/en${encounter}"]`).click();
  await expect(page).toHaveURL('/en' + encounter);
  await expect(
    page.locator(`${card}[data-monster-id="${id}"] [data-endgame-enemy-link]`).first()
  ).toBeVisible();
  await expect(page.locator('[data-endgame-summon-dialog]')).toHaveCount(0);
});

test('summoned cards keep shared and unknown HP distinct', async ({ page }) => {
  await page.goto('/enemies/4012070/#occurrences');
  await expectOnly(page, '4012070');
  await expect(
    page.locator(`${section} ${summoned} [data-endgame-hp-shared]`).first()
  ).toBeVisible();
  await page.goto('/enemies/3003013/#occurrences');
  await expectOnly(page, '3003013');
  const first = page.locator(`${section} ${summoned}`).first();
  await expect(first.locator('[data-endgame-hp]')).toHaveText('-');
  await expect(first.locator('[data-endgame-hp-shared]')).toHaveCount(0);
});

test('an empty mode keeps the appearance controls, variant query and anchor intact', async ({
  page
}) => {
  const path = '/enemies/1002011/?monster=1002011&mode=pf&mode=pf&mode=bad&mode=#occurrences';
  const loads = trackLoads(page);
  await page.goto(path);
  const area = page.locator(section);
  const empty = area.locator('[data-occurrence-empty]');
  await expect(empty).toBeVisible();
  await expect(area.locator(card)).toHaveCount(0);
  await expect(page.locator(nav)).toBeVisible();
  await expect(area.locator('[data-filter-value]')).toHaveCount(5);
  const moc = area.locator('[data-filter-value="moc"]');
  await moc.press('Enter');
  await expect(page).toHaveURL('/enemies/1002011/?monster=1002011&mode=moc&mode=pf#occurrences');
  await expect(moc).toBeFocused();
  await expectOnly(page, '1002011');
  await expect(area.locator('[data-occurrence-segment="mode"]').first()).toBeVisible();
  await page.goBack();
  await expect(empty).toBeVisible();
  await page.goForward();
  await expectOnly(page, '1002011');
  await area.locator('[data-filter-value="all"]').click();
  await expect(page).toHaveURL('/enemies/1002011/?monster=1002011#occurrences');
  expect(loads).toEqual([endpoint('1002011')]);
});

test('a single second-wave match keeps its original number and one encounter link', async ({
  page
}) => {
  await page.goto('/enemies/4064010/?mode=moc#occurrences');
  const group = page.locator('[data-occurrence-encounter="5512"]');
  await expect(group.locator('h3 a')).toHaveAttribute(
    'href',
    '/endgame/moc/1036/?encounter=5512#battle-3'
  );
  await expect(group.locator('h3 svg[aria-hidden="true"]')).toHaveCount(2);
  await expect(group.locator('[data-occurrence-segment="node"]')).toContainText('3');
  await expect(group.locator('[data-occurrence-position]')).toHaveCount(1);
  await expect(
    group.locator('[data-occurrence-wave="2"] [data-monster-id="4064010"]')
  ).toBeVisible();
  await page.locator('[data-filter-value="moc"]').click();
  await expect(page).toHaveURL('/enemies/4064010/#occurrences');
  await expect(group.locator('h3 svg[aria-hidden="true"]')).toHaveCount(3);
  await expect(group.locator('[data-occurrence-wave="2"]')).toBeVisible();
});
