import { expect, test, type Locator, type Page } from '@playwright/test';
import { nodeKey } from './occurrence-support';
import { readFileSync } from 'node:fs';
import {
  buildModeView,
  ENDGAME_MODES,
  groupEndgamePeriods
} from '../../src/lib/domain/endgame-view';
import type { EndgameMode, EndgameModeDataset } from '../../src/lib/domain/endgame';
import type { GlobalSearchIndex } from '../../src/lib/domain/search-index';

const fixedNow = new Date('2026-09-09T00:00:00+08:00');
const modeViews = ENDGAME_MODES.map((mode) => {
  const dataset = JSON.parse(
    readFileSync(`src/lib/generated/views/zh-CN/endgame/${mode}.json`, 'utf8')
  ) as EndgameModeDataset;
  return buildModeView(mode, dataset.groups, undefined, fixedNow.getTime());
});
const periodsFor = (mode: EndgameMode) =>
  groupEndgamePeriods(modeViews.find((view) => view.mode === mode)!.periods);

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(fixedNow);
});

async function gridColumnCount(locator: Locator) {
  return locator.evaluate((element) => {
    const tracks = getComputedStyle(element).gridTemplateColumns.match(/[\d.]+px/g) ?? [];
    return tracks.filter((track) => Number.parseFloat(track) > 1).length;
  });
}

async function selectLocalNode(page: Page, encounter: string) {
  const mobileTrigger = page.locator('.endgame-local-nav-trigger');
  if (await mobileTrigger.isVisible()) {
    await mobileTrigger.click();
    await page
      .locator('.endgame-local-options')
      .getByRole('option')
      .and(page.locator(`[data-value="${encounter}"]`))
      .click();
  } else {
    await page.locator(`a[href="?encounter=${encodeURIComponent(encounter)}"]:visible`).click();
  }
}

test('Endgame 搜索复用赛期卡片，敌方卡片和关卡分别提供链接', async ({ page }) => {
  const index = JSON.parse(
    readFileSync('static/generated/en/search.json', 'utf8')
  ) as GlobalSearchIndex;
  const target = index.endgameTargets.find(({ occurrences }) =>
    occurrences.some(
      ({ locator }) => locator.mode === 'aa' && locator.encounterId.endsWith(':hard')
    )
  )!;
  const { locator } = target.occurrences.find(
    ({ locator }) => locator.mode === 'aa' && locator.encounterId.endsWith(':hard')
  )!;
  const { mode, groupId, encounterId } = locator;
  const seasonHref = `/en/endgame/${mode}/${groupId}/`;
  const encounterParam = `?encounter=${encodeURIComponent(encounterId)}`;
  await page.goto(`/en/endgame/?q=${groupId}`);
  const season = page.locator(`a[data-endgame-season-card][href="${seasonHref}"]`);
  await expect(season).toBeVisible();
  await expect(season.locator('[data-slot="badge"]')).toBeVisible();

  const input = page.locator('#endgame-search-query');
  await input.fill(target.id);
  await page.locator('form:has(#endgame-search-query) button[type="submit"]').click();
  await expect(page).toHaveURL(new RegExp(`q=${target.id}$`));
  await page.locator('[data-filter-value="aa"]').click();
  const encounter = page.locator(
    `[data-occurrence-mode="aa"][data-occurrence-encounter="${encounterId}"]`
  );
  const title = encounter.getByRole('heading', { level: 3 });
  await expect(title.getByRole('link')).toHaveAttribute('href', seasonHref + encounterParam);
  await expect(
    title.locator('[data-occurrence-segment="node"], [data-occurrence-segment="mode"]')
  ).toHaveCount(0);
  await expect(title.locator('svg[aria-hidden="true"]')).toHaveCount(1);
  await expect(
    encounter
      .locator(`a[data-endgame-enemy-link][href^="/en/enemies/${target.id}/?monster="]`)
      .first()
  ).toBeVisible();
  await encounter.locator(`a[href="${seasonHref}${encounterParam}"]`).click();
  await expect(page).toHaveURL(
    (url) => url.pathname === seasonHref && url.searchParams.get('encounter') === encounterId
  );
  await expect(
    page.locator(`a[href="${encounterParam}"][aria-current="page"]`).first()
  ).toBeAttached();
});

test('Endgame 搜索单个命中直接靠左排列并保留实际波次', async ({ page }) => {
  const index = JSON.parse(
    readFileSync('static/generated/zh-CN/search.json', 'utf8')
  ) as GlobalSearchIndex;
  const target = index.endgameTargets.find(
    ({ occurrences }) =>
      occurrences.length === 1 &&
      occurrences[0].locator.mode === 'pf' &&
      occurrences[0].order.wave > 0
  )!;
  const { locator, order } = target.occurrences[0];
  await page.goto(`/endgame/?q=${target.id}`);
  const season = page.locator('[data-occurrence-node]');
  await expect(season).toHaveAttribute('data-occurrence-node', nodeKey(target.occurrences[0]));
  const card = season.locator('[data-endgame-enemy-card]');
  await expect(card).toBeVisible();
  await expect(season.locator('h3 a')).toHaveAttribute(
    'href',
    `/endgame/pf/${locator.groupId}/?encounter=${locator.encounterId}#battle-${locator.battleSlot}`
  );
  const position = season.locator('[data-occurrence-position]');
  await expect(position).toHaveAttribute('data-occurrence-wave', String(order.wave + 1));
  await expect(position.locator(':scope > p')).toContainText(String(order.wave + 1));
  await expect(position).not.toHaveAttribute('data-occurrence-stage');
  const [seasonBox, cardBox] = await Promise.all([season.boundingBox(), card.boundingBox()]);
  expect(Math.abs(seasonBox!.x - cardBox!.x)).toBeLessThanOrEqual(1);
});

test('Endgame 搜索展开下一批结果时关卡上下文保持唯一', async ({ page }) => {
  const index = JSON.parse(
    readFileSync('static/generated/zh-CN/search.json', 'utf8')
  ) as GlobalSearchIndex;
  const target = index.endgameTargets.find(
    ({ occurrences }) => occurrences.filter(({ locator }) => locator.mode === 'moc').length > 100
  )!;
  const keys = new Set(
    target.occurrences.filter(({ locator }) => locator.mode === 'moc').map(nodeKey)
  );
  await page.goto(`/endgame/?q=${target.id}&mode=moc`);
  const results = page.locator('[data-occurrence-results]');
  const nodes = results.locator('[data-occurrence-mode="moc"]');
  await expect(nodes).toHaveCount(10);
  const window = results.locator('[data-search-total]');
  await expect(window).toHaveAttribute('data-search-total', String(keys.size));
  await window.getByRole('button').click();
  await expect(nodes).toHaveCount(Math.min(20, keys.size));
  const shown = await nodes.evaluateAll((items) =>
    items.map((node) => node.getAttribute('data-occurrence-node')!)
  );
  expect(new Set(shown).size).toBe(shown.length);
  expect(shown.every((key) => keys.has(key))).toBe(true);
  await expect(nodes.locator('h3 a')).toHaveCount(shown.length);
});

test('Endgame 搜索恢复 URL，丢弃迟到结果并共享已请求的分片', async ({ page }) => {
  const index = JSON.parse(
    readFileSync('static/generated/zh-CN/search.json', 'utf8')
  ) as GlobalSearchIndex;
  const target = index.endgameTargets.find(({ occurrences }) => occurrences.length > 0)!;
  const shardPath = `/generated/zh-CN/endgame-occurrences/${target.id}`;
  const hold = Promise.withResolvers<void>();
  let indexRequests = 0;
  let shardRequests = 0;
  await page.route('**/generated/zh-CN/search.json', async (route) => {
    indexRequests += 1;
    await route.continue();
  });
  await page.route(`**${shardPath}`, async (route) => {
    shardRequests += 1;
    await hold.promise;
    await route.continue();
  });
  try {
    await page.goto('/endgame/');
    await expect(page.locator('[data-app-ready]')).toHaveAttribute('data-app-ready', 'true');
    expect(indexRequests).toBe(0);
    const input = page.locator('#endgame-search-query');
    const cards = page.locator('[data-endgame-enemy-card]');
    const empty = page.locator('main [data-slot="empty"]');
    const pendingShard = page.waitForRequest(
      (request) => new URL(request.url()).pathname === shardPath
    );
    await input.fill(target.id);
    await input.press('Enter');
    await pendingShard;
    const missing = '__not_a_matching_period_or_enemy__';
    await input.fill(missing);
    await input.press('Enter');
    await expect(empty).toBeVisible();
    const completedShard = page.waitForResponse(
      (response) => new URL(response.url()).pathname === shardPath
    );
    hold.resolve();
    await (await completedShard).finished();
    await expect(cards).toHaveCount(0);

    await page.goBack();
    await expect(input).toHaveValue(target.id);
    await expect(cards.first()).toBeVisible();
    expect(indexRequests).toBe(1);
    expect(shardRequests).toBe(1);
    await page.goForward();
    await expect(input).toHaveValue(missing);
    await page.reload();
    await expect(empty).toBeVisible();
    await input.fill('');
    await input.press('Enter');
    await expect(page).toHaveURL(/\/endgame\/$/);
    await expect(page.locator('[data-endgame-overview-card]')).toHaveCount(ENDGAME_MODES.length);
  } finally {
    hold.resolve();
  }
});

for (const locale of ['zh-CN', 'en'] as const) {
  test(`荒腔走板补充说明保留卡内排版与 locale 缺失行为 ${locale}`, async ({ page }, testInfo) => {
    const data = JSON.parse(
      readFileSync(`src/lib/generated/views/${locale}/endgame/pf.json`, 'utf8')
    ) as EndgameModeDataset;
    if (data.mode !== 'pf') throw new Error('Expected PF dataset');
    const prefix = locale === 'en' ? '/en' : '';
    const current = data.groups.find((group) => group.groupId === 2025)!;
    const missingLocale = data.groups.find((group) =>
      group.cacophony?.options.some(({ buff }) => buff.id === 3031350)
    )!;
    const noField = data.groups.find((group) =>
      group.cacophony?.options.some(({ buff }) => !buff.simpleDescriptionHash)
    )!;
    for (const group of [current, missingLocale, noField]) {
      await page.goto(`${prefix}/endgame/pf/${group.groupId}/`);
      const section = page.locator('[data-endgame-mechanics="cacophony"]');
      const tiles = section.locator('[data-buff-option-tile]');
      await expect(tiles).toHaveCount(group.cacophony!.options.length);
      for (const [index, option] of group.cacophony!.options.entries()) {
        const tile = tiles.nth(index);
        const supplement = tile.locator('[data-buff-option-supplement]');
        await expect(supplement).toHaveCount(option.buff.simpleDescription ? 1 : 0);
        if (!option.buff.simpleDescription) continue;
        await expect(supplement).toBeVisible();
        const layout = await tile.evaluate((element) => {
          const body = element.querySelector('p')!;
          const supplement = element.querySelector('[data-buff-option-supplement]')!;
          return {
            last: supplement.parentElement!.lastElementChild === supplement,
            smaller:
              parseFloat(getComputedStyle(supplement).fontSize) <
              parseFloat(getComputedStyle(body).fontSize),
            spacing: supplement.getBoundingClientRect().top - body.getBoundingClientRect().bottom,
            whiteSpace: getComputedStyle(supplement).whiteSpace,
            overflow: supplement.scrollWidth - supplement.clientWidth
          };
        });
        expect(layout).toMatchObject({ last: true, smaller: true });
        expect(['normal', 'pre-line', 'pre-wrap']).toContain(layout.whiteSpace);
        expect(layout.spacing).toBeGreaterThan(0);
        expect(layout.overflow).toBeLessThanOrEqual(1);
        await expect(supplement).not.toContainText(/#\d+\[/);
        await expect(supplement.locator('span[style*="color"]').first()).toBeVisible();
      }
      if (group === current)
        await section.screenshot({ path: testInfo.outputPath(`cacophony-${locale}.png`) });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      ).toBeLessThanOrEqual(1);
    }
    for (const route of ['as/3020', 'aa/8']) {
      await page.goto(`${prefix}/endgame/${route}/`);
      await expect(page.locator('[data-buff-option-tile]').first()).toBeVisible();
      await expect(page.locator('[data-buff-option-supplement]')).toHaveCount(0);
    }
  });
}

test('Endgame 首页、模式和赛期可以直接访问', async ({ page }) => {
  await page.goto('/endgame/');
  await expect(page.locator('[data-endgame-overview-card]')).toHaveCount(4);

  for (const mode of ['moc', 'pf', 'as', 'aa']) {
    await page.goto(`/endgame/${mode}/`);
    await expect(page.locator('.global-breadcrumb a').last()).toHaveAttribute('href', '/endgame/');
  }

  await page.goto('/endgame/moc/');
  await expect(page.locator('h1.sr-only')).toBeVisible();
  await expect(page.locator('a[href="/endgame/moc/1034/"]')).toBeVisible();

  await page.goto('/endgame/moc/1034/?encounter=5312');
  await expect(page.locator('.global-breadcrumb a').last()).toHaveAttribute(
    'href',
    '/endgame/moc/'
  );
  await expect(page.locator('.endgame-season-hero h1')).toHaveText('扫除风暴');
  await expect(page.locator('[data-battle-slot]')).toHaveCount(3);

  await page.goto('/endgame/moc/1035/');
  await expect(page.locator('.endgame-season-hero h1')).not.toHaveText('');
  await expect(
    page.locator('.endgame-season-hero').getByText('2026/09/28 – 2026/11/02', { exact: true })
  ).toBeVisible();

  await page.goto('/en/endgame/moc/1035/');
  await expect(page.locator('.endgame-season-hero h1')).not.toHaveText('');
});

test('Endgame overview 四张模式卡片直达各自展示的推荐赛期', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/endgame/');

  await expect(page.locator('.overview-hero')).toBeVisible();
  await expect(page.locator('.endgame-hero-artwork__icon')).toHaveCount(4);
  await expect(page.locator('.endgame-mode-switcher')).toHaveCount(0);
  expect(await gridColumnCount(page.locator('.endgame-overview-grid'))).toBe(3);

  const cards = page.locator('[data-endgame-overview-card]');
  await expect(cards).toHaveCount(4);
  for (const view of modeViews) {
    const period = view.periods.find(({ groupId }) => groupId === view.recommendedGroupId)!;
    const card = page.locator(`[data-endgame-overview-card="${view.mode}"]`);
    await expect(card).toContainText(period.name);
    await expect(card.locator('[data-endgame-overview-status]')).toHaveAttribute(
      'data-endgame-overview-status',
      period.status
    );
    const date = card.locator('[data-endgame-overview-date]');
    if (period.status === 'unknown') await expect(date).toHaveCount(0);
    else await expect(date).toHaveText(period.dateLabel);
    await expect(card).toHaveAttribute('href', `/endgame/${view.mode}/${period.groupId}/`);
  }
  await expect(page.locator('[data-endgame-overview-card="moc"]')).toContainText(
    '2026/08/17 – 2026/09/28'
  );
  await expect(page.locator('[data-endgame-overview-card="pf"]')).toContainText(
    '2026/08/03 – 2026/09/14'
  );
});

test('Endgame mode archive 按真实状态共享 Current、Upcoming、Unknown 与 History 布局', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });

  await page.goto('/endgame/moc/');
  await expect(page.locator('#endgame-unknown-periods')).toBeVisible();
  await expect(page.locator('#endgame-historical-periods')).toBeVisible();
  await expect(page.locator('#endgame-current-periods')).toBeVisible();
  await expect(page.locator('#endgame-upcoming-periods')).toBeVisible();
  const mocCurrent = page.locator('[data-endgame-season-card="current"]');
  await expect(mocCurrent).toHaveCount(1);
  await expect(mocCurrent).toContainText('扫除风暴');
  const mocUpcoming = page.locator('[data-endgame-season-card="upcoming"]');
  await expect(mocUpcoming).toHaveCount(periodsFor('moc').upcoming.length);
  for (const [index, period] of periodsFor('moc').upcoming.entries()) {
    await expect(mocUpcoming.nth(index)).toHaveAttribute('href', `/endgame/moc/${period.groupId}/`);
  }
  const mocUnknown = page.locator('[data-endgame-season-card="unknown"]');
  await expect(mocUnknown).toHaveCount(periodsFor('moc').unknown.length);
  await expect(mocUnknown.locator('.endgame-season-card__date')).toHaveText(
    periodsFor('moc').unknown.map(({ dateLabel }) => dateLabel)
  );
  await expect(page.locator('[data-endgame-season-card="historical"]')).toHaveCount(
    periodsFor('moc').historical.length
  );
  const sweep = page.locator('a[href="/endgame/moc/1034/"]');
  await expect(sweep).toHaveAttribute('href', '/endgame/moc/1034/');
  await expect(sweep.locator('.endgame-season-card__footer > span').first()).toContainText('12');

  await page.goto('/endgame/pf/');
  await expect(page.locator('#endgame-current-periods')).toBeVisible();
  await expect(page.locator('#endgame-upcoming-periods')).toBeVisible();
  await expect(page.locator('#endgame-historical-periods')).toBeVisible();
  await expect(page.locator('#endgame-unknown-periods')).toHaveCount(0);
  const current = page.locator('[data-endgame-season-card="current"]');
  const upcoming = page.locator('[data-endgame-season-card="upcoming"]');
  const futureCard = upcoming.first();
  const history = page.locator('[data-endgame-season-card="historical"]');
  await expect(current).toHaveCount(1);
  await expect(current).toContainText('构事生意');
  await expect(upcoming).toHaveCount(periodsFor('pf').upcoming.length);
  await expect(upcoming.first()).toHaveAttribute(
    'href',
    `/endgame/pf/${periodsFor('pf').upcoming[0].groupId}/`
  );
  await expect(history).toHaveCount(periodsFor('pf').historical.length);
  await expect(current.locator('.endgame-season-card__watermark')).toHaveAttribute(
    'aria-hidden',
    'true'
  );
  await expect(upcoming.locator('.endgame-season-card__watermark')).toHaveCount(0);
  await expect(history.locator('.endgame-season-card__watermark')).toHaveCount(0);
  await expect(page.locator('.endgame-period-status')).toHaveCount(0);
  await current.focus();
  await expect(current).toBeFocused();
  expect(await current.evaluate((element) => getComputedStyle(element).boxShadow)).not.toBe('none');
  for (const width of [320, 390, 768, 1280, 1600]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const card of [current, futureCard, history.first()]) {
      await expect(card.locator('[data-slot="card"]')).toHaveCount(1);
      await expect(card.locator('[data-slot="separator"]')).toHaveCount(1);
      await expect(card.locator('a, button')).toHaveCount(0);
      const layout = await card.locator('h3').evaluate((title) => ({
        client: title.clientWidth,
        scroll: title.scrollWidth,
        whitespace: getComputedStyle(title).whiteSpace
      }));
      expect(layout.scroll).toBeLessThanOrEqual(layout.client + 1);
      expect(layout.whitespace).not.toBe('nowrap');
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
    ).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });

  await page.goto('/endgame/as/');
  for (const [status, periods] of Object.entries(periodsFor('as'))) {
    await expect(page.locator(`[data-endgame-season-card="${status}"]`)).toHaveCount(
      periods.length
    );
  }

  await page.goto('/endgame/aa/');
  await expect(page.locator('#endgame-unknown-periods')).toBeVisible();
  await expect(page.locator('[data-endgame-season-card="unknown"]')).toHaveCount(
    periodsFor('aa').unknown.length
  );
  await expect(page.locator('[data-endgame-season-card="current"]')).toHaveCount(0);
  await expect(page.locator('[data-endgame-season-card="upcoming"]')).toHaveCount(0);
  await expect(page.locator('[data-endgame-season-card="historical"]')).toHaveCount(0);
});

test('Endgame floating switcher 保持四项页面导航与独立页面标题', async ({ page }) => {
  await page.goto('/endgame/pf/2025/?encounter=20254');
  const modeNav = page.locator('.endgame-mode-switcher__island');
  const expectedModes = ['/endgame/moc/', '/endgame/pf/', '/endgame/as/', '/endgame/aa/'] as const;
  await expect(modeNav.getByRole('link')).toHaveCount(4);
  for (const href of expectedModes) {
    await expect(modeNav.locator(`a[href="${href}"]`)).toHaveAttribute('href', href);
  }
  const activeMode = modeNav.locator('a[href="/endgame/pf/"]');
  await expect(activeMode).toHaveAttribute('aria-current', 'page');
  await expect(activeMode.getByRole('heading')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '构事生意', level: 1 })).toBeVisible();
});

test('Endgame floating switcher 使用模式 accent 并在长页面滚动时吸附', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  const expectations = [
    ['/endgame/moc/', '--endgame-moc'],
    ['/endgame/pf/', '--endgame-pf'],
    ['/endgame/as/', '--endgame-as'],
    ['/endgame/aa/', '--endgame-aa']
  ] as const;

  for (const [url, accent] of expectations) {
    await page.goto(url);
    const active = page.locator('.endgame-mode-switcher a[aria-current="page"]');
    await expect(active).toHaveAttribute('aria-current', 'page');
    expect(
      await active.evaluate((element) =>
        getComputedStyle(element).getPropertyValue('--endgame-accent').trim()
      )
    ).toBe(
      await page.evaluate(
        (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim(),
        accent
      )
    );
  }

  await page.goto('/endgame/moc/');
  const switcher = page.locator('.endgame-mode-switcher');
  await page.evaluate(() => window.scrollTo(0, 1200));
  await page.waitForTimeout(500);
  expect(await switcher.evaluate((element) => getComputedStyle(element).position)).toBe('sticky');
  const stickyTop = await switcher.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).top)
  );
  expect((await switcher.boundingBox())!.y).toBeCloseTo(stickyTop, 0);
});

test('Endgame desktop local rail 保持窄栏、active ownership 与原 query href', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/endgame/moc/1034/?encounter=5312');
  const rail = page.locator('.endgame-local-nav');
  await expect(rail).toBeVisible();
  expect((await rail.boundingBox())?.width).toBeLessThanOrEqual(160);
  await expect(rail.getByRole('link')).toHaveCount(12);
  await expect(rail.locator('a[href="?encounter=5312"]')).toHaveAttribute('aria-current', 'page');
  await expect(rail.locator('a[href="?encounter=5301"]')).toBeVisible();
  await expect(page.locator('.endgame-encounter-nav, .aa-encounter-nav')).toHaveCount(0);
  await expect(page.locator('.endgame-local-nav-mobile')).toBeHidden();

  await page.goto('/endgame/aa/8/?encounter=804%3Anormal');
  const aaRail = page.locator('.endgame-local-nav');
  await expect(aaRail.locator('section')).toHaveCount(2);
  await expect(aaRail.locator('a[href="?encounter=804%3Anormal"]')).toHaveAttribute(
    'aria-current',
    'page'
  );
});

test('MoC、PF、AS 与全部 AA 关卡使用共享 Hero', async ({ page }) => {
  for (const scenario of [
    { url: '/endgame/moc/1034/?encounter=5312', metadata: [] },
    {
      url: '/endgame/pf/2025/?encounter=20254',
      groupId: '2025',
      title: '构事生意',
      metadata: ['2026/08/03 – 2026/09/14']
    },
    {
      url: '/endgame/as/3020/?encounter=30204',
      groupId: '3020',
      title: '仙客天狼',
      metadata: ['2026/08/31 – 2026/10/05']
    },
    {
      url: '/endgame/aa/8/?encounter=801%3Apreliminary',
      groupId: '8',
      title: '尘世卷中',
      metadata: ['-']
    },
    {
      url: '/endgame/aa/8/?encounter=804%3Anormal',
      groupId: '8',
      title: '尘世卷中',
      metadata: ['-']
    }
  ] as const) {
    await page.goto(scenario.url);
    await expect(page.locator('select')).toHaveCount(0);
    const groupId = scenario.groupId;
    const title = scenario.title;
    if (groupId === undefined || title === undefined) continue;

    const hero = page.locator('.endgame-season-hero');
    await expect(hero.locator('.endgame-season-hero__eyebrow')).toContainText(groupId);
    await expect(hero.locator('h1')).toHaveText(title);
    for (const text of scenario.metadata) await expect(hero).toContainText(text);
  }
});

test('MoC 相同记忆紊流只展示一次并保留 GameText 格式', async ({ page }) => {
  await page.goto('/endgame/moc/1034/?encounter=5312');
  const turbulence = page.locator('[data-endgame-mechanics="memory-turbulence"]');
  await expect(turbulence).toHaveCount(1);
  const surface = turbulence.locator('.season-mechanic-card');
  await expect(surface.locator('h2')).toBeVisible();
  await expect(turbulence.locator(':scope > .section-heading')).toHaveCount(0);
  const percentage = turbulence.locator('[data-game-color="#f29e38ff"]').filter({ hasText: '80%' });
  await expect(percentage).toHaveCount(1);
  await expect(turbulence).toContainText('1回合');
  await expect(turbulence.locator('img')).toHaveCount(0);
});

test('PF 战意机制复用 segmented MechanicSectionCard，荒腔走板保持静态中性', async ({ page }) => {
  await page.goto('/endgame/pf/2025/?encounter=20254');
  const battleWill = page.locator('[data-endgame-mechanics="battle-will"]');
  const fixedSurface = battleWill.locator('.season-mechanic-card');
  await expect(fixedSurface).toHaveCount(1);
  await expect(fixedSurface.locator('h2')).toBeVisible();
  await expect(battleWill.locator('.season-mechanic-card__segment')).toHaveCount(3);
  await expect(battleWill.locator('.season-mechanic-card__segment h3')).toHaveText([
    '追加攻击',
    '战熄潮平',
    '战意汹涌'
  ]);
  await expect(battleWill.getByRole('heading', { name: '追加攻击' })).toBeVisible();
  await expect(battleWill.getByRole('heading', { name: '战熄潮平' })).toBeVisible();
  await expect(battleWill.getByRole('heading', { name: '战意汹涌' })).toBeVisible();
  await expect(fixedSurface.locator('h2')).toHaveCSS('color', 'rgb(241, 220, 162)');

  const cacophony = page.locator('[data-endgame-mechanics="cacophony"]');
  await expect(cacophony.locator('[data-buff-option-tile]')).toHaveCount(3);
  await expect(cacophony.getByRole('heading', { name: '暴言' })).toBeVisible();
  await expect(cacophony.getByRole('heading', { name: '高论' })).toBeVisible();
  await expect(cacophony.getByRole('heading', { name: '快嘴' })).toBeVisible();
  await expect(cacophony.locator('button, input, [role="button"], [tabindex]')).toHaveCount(0);
  await expect(cacophony.locator('img')).toHaveCount(0);
  await expect(cacophony.locator('[data-buff-option-tile][data-slot="card"]')).toHaveCount(3);

  await page.goto('/endgame/pf/2001/?encounter=20014');
  const historical = page.locator('[data-endgame-mechanics="battle-will"]');
  await expect(historical.locator('.season-mechanic-card__segment')).toHaveCount(1);
  await expect(historical.locator('[data-season-mechanic-segments]')).toHaveAttribute(
    'data-season-mechanic-segments',
    '1'
  );
});

test('AS 节点使用 BossDossier、共享敌方卡、首领特性与中性终焉公理', async ({ page }) => {
  await page.goto('/endgame/as/3020/?encounter=30204');
  const aftertaste = page.locator('[data-endgame-mechanics="aftertaste"]');
  await expect(aftertaste.locator('h2')).toBeVisible();
  await expect(aftertaste.locator('.season-mechanic-card')).toHaveCount(1);
  await expect(page.locator('[data-endgame-mechanics="axiom"]')).toHaveCount(3);
  await expect(page.locator('[data-endgame-mechanics="boss-traits"]')).toHaveCount(3);
  for (const slot of ['1', '2', '3']) {
    const battle = page.locator(`[data-as-battle-slot="${slot}"]`);
    await expect(battle.locator('[data-as-boss-dossier]')).toBeVisible();
    await expect(battle.locator('[data-as-boss-roster]')).toBeVisible();
    await expect(battle.locator('[data-endgame-mechanics="boss-traits"]')).toBeVisible();
    await expect(battle.locator('h3')).toContainText(slot);
    await expect(battle.locator('[data-endgame-enemy-card]')).toHaveCount(1);
    await expect(battle.locator('[data-endgame-enemy-card]')).toHaveAttribute(
      'data-enemy-card-variant',
      'standard'
    );
    await expect(battle.locator('[data-endgame-enemy-card] .endgame-enemy__level')).toHaveText(
      'Lv.90'
    );
    await expect(battle.locator('[data-endgame-mechanics="axiom"]')).toHaveCount(1);
    await expect(
      battle.locator('[data-endgame-mechanics="axiom"] [data-buff-option-tile]')
    ).toHaveCount(3);
    await expect(
      battle.locator('[data-endgame-mechanics="axiom"] button, input, [role="button"], [tabindex]')
    ).toHaveCount(0);
    await expect(battle.locator('[data-as-boss-traits] .endgame-mechanic-entry')).toHaveCount(4);
    const dossierBox = await battle.locator('[data-as-boss-dossier]').boundingBox();
    const axiomBox = await battle.locator('[data-endgame-mechanics="axiom"]').boundingBox();
    expect(dossierBox).not.toBeNull();
    expect(axiomBox).not.toBeNull();
    expect(axiomBox!.y).toBeGreaterThan(dossierBox!.y + dossierBox!.height);
  }
  const slotOne = page.locator('[data-as-battle-slot="1"]');
  await expect(slotOne.getByRole('heading', { name: '坚防守备', exact: true })).toBeVisible();
  await expect(slotOne.getByRole('heading', { name: '丰亨豫大', exact: true })).toBeVisible();
  await expect(slotOne.getByRole('heading', { name: '如鹿添翼', exact: true })).toBeVisible();
  await expect(slotOne.getByRole('heading', { name: '仙光夺目', exact: true })).toBeVisible();
  await expect(slotOne.locator('[data-as-boss-traits]')).toContainText('50%');
  await expect(slotOne.locator('[data-as-boss-traits]')).toContainText('100%');
  const traitList = slotOne.locator('[data-as-boss-traits]');
  const traitCount = await traitList.locator('.endgame-mechanic-entry').count();
  await expect(traitList.locator(':scope > [data-slot="separator"]')).toHaveCount(
    Math.max(0, traitCount - 1)
  );
  await expect(
    slotOne
      .locator('[data-as-boss-traits] .endgame-mechanic-entry')
      .first()
      .locator('[data-stage-effect-explanations]')
  ).toHaveCount(0);
  const slotThreeExplanations = page.locator(
    '[data-as-battle-slot="3"] [data-stage-effect-explanations]'
  );
  await expect(slotThreeExplanations).toHaveCount(1);
  expect(
    await slotThreeExplanations.evaluate((explanations) => {
      const trait = explanations.closest('.endgame-mechanic-entry');
      return (
        trait !== null &&
        trait.contains(explanations) &&
        trait.querySelector(':scope > p')?.compareDocumentPosition(explanations) ===
          Node.DOCUMENT_POSITION_FOLLOWING
      );
    })
  ).toBe(true);
  expect(
    await slotThreeExplanations
      .locator('[data-extra-effect]')
      .evaluateAll((items) => items.map((item) => item.getAttribute('data-extra-effect')))
  ).toEqual(['501401001', '70000318']);
  await slotThreeExplanations.locator('summary').click();
  await expect(slotThreeExplanations).toContainText('连麦PK');
  await expect(slotThreeExplanations).toContainText('韧性锁止');
  expect(await slotThreeExplanations.textContent()).not.toContain('501401001');
  await expect(page.locator('[data-endgame-mechanics] img')).toHaveCount(0);
  await expect(page.locator('[data-endgame-enemy-card]')).toHaveCount(3);
  await expect(page.locator('[data-as-boss-profile], .as-enemy-profile-card')).toHaveCount(0);
});

test('AS 多敌人 slot 在固定一卡宽 roster 中纵向排列并保留完整战斗数据', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/endgame/as/3001/?encounter=30014');
  const slot = page.locator('[data-as-battle-slot="1"]');
  const enemies = slot.locator('[data-endgame-enemy-card]');
  await expect(enemies).toHaveCount(2);
  expect(
    await enemies.evaluateAll((cards) =>
      cards.every((card) => card.getAttribute('data-enemy-card-variant') === 'standard')
    )
  ).toBe(true);
  await expect(enemies.locator('.endgame-enemy__name')).toHaveText(['无望冽风的幻灭者', '杰帕德']);
  const enemyBoxes = await enemies.evaluateAll((cards) =>
    cards.map((card) => ({
      x: card.getBoundingClientRect().x,
      y: card.getBoundingClientRect().y,
      width: card.getBoundingClientRect().width
    }))
  );
  expect(Math.round(enemyBoxes[0].x)).toBe(Math.round(enemyBoxes[1].x));
  expect(enemyBoxes[1].y).toBeGreaterThan(enemyBoxes[0].y);
  expect(enemyBoxes.every(({ width }) => width <= 260.5)).toBe(true);
  for (const monsterId of ['100401404', '100402604']) {
    const enemy = slot.locator(`[data-monster-id="${monsterId}"]`);
    await expect(enemy.locator('.endgame-enemy__level')).toHaveText('Lv.90');
    await expect(enemy.locator('[data-endgame-hp]')).toBeVisible();
    await expect(enemy.locator('[data-endgame-speed]')).toBeVisible();
    await expect(enemy.locator('[data-endgame-toughness]')).toBeVisible();
    await expect(enemy.locator('.endgame-weaknesses')).toBeVisible();
  }
  await expect(slot.locator('[data-as-boss-profile], .as-enemy-profile-card')).toHaveCount(0);
  await expect(slot.locator('[data-as-boss-dossier]')).toBeVisible();
  const roster = slot.locator('[data-as-boss-roster]');
  await expect(roster).toBeVisible();
  await expect(roster.locator('[data-endgame-enemy-card]')).toHaveCount(2);
  await expect(slot.locator('[data-endgame-mechanics="axiom"]')).toHaveCount(1);
  await expect(slot.locator('[data-endgame-mechanics="boss-traits"]')).toHaveCount(1);
});

test('AS mismatch 继续使用实际 Stage 首领，并保留 slot-owned traits', async ({ page }) => {
  await page.goto('/endgame/as/3011/?encounter=30114');
  const slot = page.locator('[data-as-battle-slot="2"]');
  await expect(slot.locator('[data-monster-id="203501204"]')).toBeVisible();
  await expect(slot.locator('[data-as-boss-traits] .endgame-mechanic-entry')).toHaveCount(4);
  await expect(slot).not.toContainText('蛊言妄念的蚀心兽');
  expect(await page.content()).not.toContain('203302204');
});

test('AS malformed 首领特性被省略且不产生空文案', async ({ page }) => {
  await page.goto('/endgame/as/3003/?encounter=30034');
  const slot = page.locator('[data-as-battle-slot="2"]');
  await expect(slot.locator('[data-as-boss-traits] .endgame-mechanic-entry')).toHaveCount(3);
  await expect(slot).not.toContainText('枯木逢春');
  expect(
    await slot
      .locator('[data-as-boss-traits] .endgame-mechanic-entry__title')
      .evaluateAll((headings) => headings.every((heading) => !!heading.textContent?.trim()))
  ).toBe(true);
});

test('AA normal/hard 共用新详情组合，并在棋局特性与波次之间复用裁决象限', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/endgame/aa/8/?encounter=804%3Anormal');
  const detail = page.locator('[data-aa-stage-detail]');
  const quadrant = page.locator('[data-endgame-mechanics="judgment-quadrant"]');
  const traits = page.locator('[data-endgame-mechanics="chess-traits"]');
  const waves = page.locator('[data-aa-waves]');
  await expect(detail).toHaveCount(1);
  expect(
    await detail
      .locator(':scope > [data-endgame-mechanics], :scope > [data-aa-waves]')
      .evaluateAll((sections) =>
        sections.map((section) => section.getAttribute('data-endgame-mechanics') ?? 'waves')
      )
  ).toEqual(['chess-traits', 'judgment-quadrant', 'waves']);
  await expect(quadrant).toHaveCount(1);
  await expect(quadrant.locator('h2')).toBeVisible();
  await expect(quadrant.locator('[data-buff-option-tile]')).toHaveCount(3);
  await expect(quadrant.locator('input, button, [role="radio"], [role="checkbox"]')).toHaveCount(0);
  await expect(traits.getByRole('heading', { name: '激怒', exact: true })).toBeVisible();
  await expect(traits.getByRole('heading', { name: '均衡', exact: true })).toBeVisible();
  await expect(traits.getByText('激怒+', { exact: true })).toHaveCount(0);
  await expect(traits.locator('[data-mechanic-tone="debuff"]')).toHaveCount(1);
  await expect(waves.locator('[data-endgame-wave-group]')).toHaveCount(2);
  await expect(waves.locator('[data-endgame-enemy-card]')).toHaveCount(4);
  await expect(waves.locator('.endgame-enemy__level')).toHaveText([
    'Lv.100',
    'Lv.100',
    'Lv.100',
    'Lv.100'
  ]);
  await selectLocalNode(page, '804:hard');
  await expect(page).toHaveURL(/encounter=804%3Ahard/);
  await expect(quadrant).toHaveCount(1);
  await expect(traits.getByRole('heading', { name: '激怒+', exact: true })).toBeVisible();
  await expect(traits.getByRole('heading', { name: '均衡+', exact: true })).toBeVisible();
  await expect(traits.getByRole('heading', { name: '激怒', exact: true })).toHaveCount(0);
  await expect(waves.locator('.endgame-enemy__level')).toHaveText([
    'Lv.120',
    'Lv.120',
    'Lv.120',
    'Lv.120'
  ]);
  await selectLocalNode(page, '801:preliminary');
  await expect(page).toHaveURL(/encounter=801%3Apreliminary/);
  await expect(page.locator('[data-endgame-mechanics="judgment-quadrant"]')).toHaveCount(0);
  await expect(page.locator('[data-aa-stage-detail]')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: '挑衅', exact: true })).toBeVisible();
});

test('AA 骑士关卡标题先于棋局特性与共享波次', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/endgame/aa/8/?encounter=801%3Apreliminary');
  const main = page.locator('.endgame-main-content');
  const knight = main.locator('[data-aa-stage-detail]');
  const singleTraits = knight.locator('[data-endgame-mechanics="chess-traits"]');

  await expect(
    page.locator('.endgame-local-nav a[href="?encounter=801%3Apreliminary"]')
  ).toHaveAttribute('aria-current', 'page');
  await expect(singleTraits.locator('h2')).toBeVisible();
  await expect(singleTraits.getByRole('heading', { name: '挑衅', level: 3 })).toBeVisible();
  await expect(singleTraits.locator('[data-mechanic-tone="debuff"]')).toHaveCount(1);
  expect(await gridColumnCount(singleTraits.locator('[data-mechanic-section-segments]'))).toBe(1);
  await expect(
    knight
      .getByRole('heading', { level: 2 })
      .first()
      .locator('..')
      .locator('[data-endgame-recommended-elements]')
  ).toBeVisible();

  await page.goto('/endgame/aa/8/?encounter=802%3Apreliminary');
  const traits = page.locator('[data-endgame-mechanics="chess-traits"]');
  const surface = traits.locator('[data-mechanic-tone="debuff"]');
  const segments = traits.locator('.mechanic-section-card__segment');
  await expect(segments).toHaveCount(2);
  await expect(segments.locator('h3')).toHaveText(['破势', '失能']);
  expect(await gridColumnCount(traits.locator('[data-mechanic-section-segments]'))).toBe(2);
  const segmentBoxes = await segments.evaluateAll((items) =>
    items.map((item) => ({
      x: item.getBoundingClientRect().x,
      width: item.getBoundingClientRect().width
    }))
  );
  expect(Math.abs(segmentBoxes[0].width - segmentBoxes[1].width)).toBeLessThanOrEqual(1);
  expect(segmentBoxes[1].x).toBeGreaterThan(segmentBoxes[0].x);

  const debuffStyle = await surface.evaluate((element) => {
    const style = getComputedStyle(element.querySelector('[data-slot="card"]')!);
    const token = element.querySelector<HTMLElement>('[data-game-color]');
    const orangeProbe = document.createElement('span');
    orangeProbe.style.color = '#f29e38';
    document.body.append(orangeProbe);
    const sourceOrange = getComputedStyle(orangeProbe).color;
    orangeProbe.remove();
    return {
      borderLeftWidth: style.borderLeftWidth,
      borderLeftColor: style.borderLeftColor,
      backgroundColor: style.backgroundColor,
      backgroundImage: style.backgroundImage,
      tokenColor: token ? getComputedStyle(token).color : '',
      sourceOrange
    };
  });
  expect(debuffStyle.borderLeftWidth).toBe('2px');
  expect(debuffStyle.borderLeftColor).not.toBe('rgba(0, 0, 0, 0)');
  expect(debuffStyle.backgroundColor).not.toBe('rgb(251, 69, 84)');
  await expect(surface.locator(':scope > [data-slot="card"]')).toHaveCount(1);
  expect(debuffStyle.tokenColor).not.toBe(debuffStyle.sourceOrange);

  const waveLayout = page.locator('[data-aa-waves] [data-wave-layout="paired"]');
  const waveGroups = waveLayout.locator('[data-endgame-wave-group]');
  await expect(waveGroups).toHaveCount(2);
  const waveHeadings = await waveGroups.locator('h4').allTextContents();
  expect(waveHeadings).toHaveLength(2);
  expect(waveHeadings[0]).toContain('1');
  expect(waveHeadings[1]).toContain('2');
  await expect(waveGroups.nth(0).locator('[data-endgame-enemy-card]')).toHaveCount(2);
  await expect(waveGroups.nth(1).locator('[data-endgame-enemy-card]')).toHaveCount(2);
  await expect(waveGroups.locator('.endgame-enemy__level')).toHaveText([
    'Lv.95',
    'Lv.95',
    'Lv.95',
    'Lv.95'
  ]);
  expect(
    await waveGroups
      .locator('[data-endgame-enemy-card]')
      .evaluateAll((cards) =>
        cards.every((card) => card.getAttribute('data-enemy-card-variant') === 'standard')
      )
  ).toBe(true);

  for (const [width, sameRow] of [
    [1440, true],
    [1200, false],
    [900, false],
    [390, false]
  ] as const) {
    await page.setViewportSize({ width, height: 1000 });
    const positions = await waveGroups.evaluateAll((groups) =>
      groups.map((group) => ({
        y: group.getBoundingClientRect().y,
        width: group.getBoundingClientRect().width
      }))
    );
    expect(Math.round(positions[0].y) === Math.round(positions[1].y)).toBe(sameRow);
    if (!sameRow) expect(positions[1].y).toBeGreaterThan(positions[0].y);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  for (const grid of await waveLayout.locator('[data-enemy-grid]').all()) {
    expect(await gridColumnCount(grid)).toBe(1);
  }
});

test('AA 王棋的棋局特性、裁决象限与波次保持纵向节奏并复用共享响应式', async ({ page }) => {
  await page.goto('/endgame/aa/8/?encounter=804%3Anormal');
  const detail = page.locator('[data-aa-stage-detail]');
  const traits = detail.locator('[data-endgame-mechanics="chess-traits"]');
  const quadrant = detail.locator('[data-endgame-mechanics="judgment-quadrant"]');
  const waves = detail.locator('[data-aa-waves]');

  for (const [width, traitColumns, optionColumns] of [
    [1440, 2, 3],
    [1200, 2, 3],
    [900, 2, 2],
    [390, 1, 1]
  ] as const) {
    await page.setViewportSize({ width, height: 1000 });
    expect(await gridColumnCount(traits.locator('[data-mechanic-section-segments]'))).toBe(
      traitColumns
    );
    expect(await gridColumnCount(quadrant.locator('[data-buff-option-grid]'))).toBe(optionColumns);
    const traitBox = await traits.boundingBox();
    const quadrantBox = await quadrant.boundingBox();
    const wavesBox = await waves.boundingBox();
    expect(traitBox).not.toBeNull();
    expect(quadrantBox).not.toBeNull();
    expect(wavesBox).not.toBeNull();
    expect(traitBox!.y).toBeLessThan(quadrantBox!.y);
    expect(quadrantBox!.y).toBeLessThan(wavesBox!.y);
    expect(Math.abs(traitBox!.x - quadrantBox!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(quadrantBox!.x - wavesBox!.x)).toBeLessThanOrEqual(1);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
  }
});

test('AA 单波单敌人自然使用共享 WaveLayout，不产生王棋专属布局', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/endgame/aa/2/?encounter=204%3Anormal');
  const layout = page.locator('[data-aa-waves] [data-wave-layout="paired"]');
  const group = layout.locator('[data-endgame-wave-group]');
  const card = group.locator('[data-endgame-enemy-card]');

  await expect(group).toHaveCount(1);
  await expect(group.locator('h4')).toContainText('1');
  await expect(card).toHaveCount(1);
  await expect(card.locator('.endgame-enemy__level')).toHaveText('Lv.100');
  const layoutBox = await layout.boundingBox();
  const groupBox = await group.boundingBox();
  expect(layoutBox).not.toBeNull();
  expect(groupBox).not.toBeNull();
  expect(Math.abs(layoutBox!.x - groupBox!.x)).toBeLessThanOrEqual(1);
  expect(groupBox!.width).toBeLessThanOrEqual(260);
  for (const width of [1200, 900, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
    ).toBeLessThanOrEqual(1);
  }
});

test('PF 只显示波内唯一敌人类型', async ({ page }) => {
  await page.goto('/endgame/pf/2025/?encounter=20254');
  const firstBattle = page.locator('[data-battle-slot="1"]');
  await expect(page.locator('.pf-encounter-heading h2')).toContainText('构事生意');
  await expect(firstBattle.locator('h3')).toContainText('1');
  const waveHeadings = await firstBattle.locator('[data-wave] h4').allTextContents();
  expect(waveHeadings).toHaveLength(3);
  for (const [index, heading] of waveHeadings.entries()) expect(heading).toContain(`${index + 1}`);
  await expect(firstBattle.locator('[data-wave="spawn-303230411"] .endgame-enemy')).toHaveCount(4);
  await expect(firstBattle.locator('[data-wave="spawn-303230412"] .endgame-enemy')).toHaveCount(3);
  await expect(firstBattle.locator('[data-wave="spawn-303230413"] .endgame-enemy')).toHaveCount(3);
  await expect(firstBattle.locator('.endgame-enemy__count')).toHaveCount(0);
  const cards = firstBattle.locator('[data-endgame-enemy-card]');
  expect(
    await cards.evaluateAll((items) =>
      items.every((item) => item.getAttribute('data-endgame-enemy-level') === '85')
    )
  ).toBe(true);
  await expect(cards.first().locator('.endgame-enemy__level')).toHaveText('Lv.85');
});

test('敌方实体卡采用 portrait-first 信息层级并保留全部战斗字段', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/endgame/moc/1034/?encounter=5312');
  const card = page.locator('[data-endgame-enemy-card]').first();
  const artwork = card.locator('.endgame-enemy__artwork');
  const name = card.locator('.endgame-enemy__name');
  await expect(card).toHaveAttribute('data-enemy-card-variant', 'standard');
  await expect(card).toHaveAttribute('data-endgame-enemy-level', '95');
  await expect(card.locator('.endgame-enemy__level')).toHaveText('Lv.95');
  await expect(card.locator('[data-endgame-hp]')).toBeVisible();
  await expect(card.locator('[data-endgame-speed]')).toBeVisible();
  await expect(card.locator('[data-endgame-toughness]')).toBeVisible();
  await expect(card.locator('.endgame-weaknesses')).toBeVisible();

  const cardBox = await card.boundingBox();
  const artworkBox = await artwork.boundingBox();
  const nameBox = await name.boundingBox();
  expect(cardBox).not.toBeNull();
  expect(artworkBox).not.toBeNull();
  expect(nameBox).not.toBeNull();
  expect(cardBox!.width).toBeLessThanOrEqual(262);
  expect(cardBox!.height).toBeGreaterThan(cardBox!.width);
  expect(artworkBox!.y + artworkBox!.height).toBeLessThanOrEqual(nameBox!.y);
  const identityBox = await card.locator('.endgame-enemy__identity').boundingBox();
  const statsBox = await card.locator('.endgame-enemy__stats').boundingBox();
  expect(identityBox).not.toBeNull();
  expect(statsBox).not.toBeNull();
  expect(statsBox!.y - (identityBox!.y + identityBox!.height)).toBeLessThanOrEqual(20);

  const battleSurface = await page.locator('[data-battle-slot="1"]').evaluate((element) => ({
    background: getComputedStyle(element).backgroundColor,
    borderRadius: getComputedStyle(element).borderRadius,
    paddingTop: getComputedStyle(element).paddingTop
  }));
  expect(battleSurface).toEqual({
    background: 'rgba(0, 0, 0, 0)',
    borderRadius: '0px',
    paddingTop: '0px'
  });

  await page.goto('/endgame/moc/101/?encounter=108');
  await expect(page.locator('.endgame-enemy__count').first()).toHaveText(/^×[2-9]\d*$/);
});

test('PF 保留 compact variant 并固定一波一行，AS 与其它模式继续使用原布局', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });

  await page.goto('/endgame/pf/2025/?encounter=20254');
  await expect(page.locator('[data-endgame-enemy-card]').first()).toHaveAttribute(
    'data-enemy-card-variant',
    'compact'
  );
  const pfWaves = page.locator('[data-battle-slot="1"] [data-wave-layout="stacked"]');
  await expect(pfWaves.locator('[data-wave]')).toHaveCount(3);
  const waveBoxes = await pfWaves.locator('[data-wave]').evaluateAll((waves) =>
    waves.map((wave) => {
      const box = wave.getBoundingClientRect();
      return { width: box.width, y: box.y };
    })
  );
  expect(waveBoxes[1].y).toBeGreaterThan(waveBoxes[0].y);
  expect(waveBoxes[2].y).toBeGreaterThan(waveBoxes[1].y);
  expect(
    Math.max(...waveBoxes.map(({ width }) => width)) -
      Math.min(...waveBoxes.map(({ width }) => width))
  ).toBeLessThanOrEqual(1);
  const firstWaveCardY = await pfWaves
    .locator('[data-wave]')
    .first()
    .locator('[data-endgame-enemy-card]')
    .evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().y));
  expect(new Set(firstWaveCardY.map(Math.round)).size).toBe(1);

  for (const width of [1200, 900, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    const rows = await pfWaves
      .locator('[data-wave]')
      .evaluateAll((waves) => waves.map((wave) => wave.getBoundingClientRect().y));
    expect(rows[1]).toBeGreaterThan(rows[0]);
    expect(rows[2]).toBeGreaterThan(rows[1]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
    ).toBeLessThanOrEqual(1);
  }

  await page.setViewportSize({ width: 1440, height: 1000 });

  await page.goto('/endgame/as/3020/?encounter=30204');
  await expect(page.locator('[data-endgame-enemy-card]')).toHaveCount(3);
  expect(
    await page
      .locator('[data-endgame-enemy-card]')
      .evaluateAll((cards) =>
        cards.every((card) => card.getAttribute('data-enemy-card-variant') === 'standard')
      )
  ).toBe(true);
  await expect(page.locator('[data-as-boss-profile], .as-enemy-profile-card')).toHaveCount(0);

  await page.goto('/endgame/aa/8/?encounter=804%3Ahard');
  await expect(page.locator('[data-endgame-enemy-card]').first()).toHaveAttribute(
    'data-enemy-card-variant',
    'standard'
  );
});

test('PF 非 canonical Monster 展示具体实例弱点', async ({ page }) => {
  await page.goto('/endgame/pf/2001/?encounter=20011');
  const enemy = page.locator('[data-monster-id="800205005"]').first();
  await expect(enemy).toBeVisible();
  const weaknesses = enemy.locator('.endgame-weaknesses [data-icon-kind="element"]');
  await expect(weaknesses).toHaveCount(2);
  expect(
    await weaknesses.evaluateAll((items) =>
      items.map((item) => [item.getAttribute('role'), item.getAttribute('aria-label')])
    )
  ).toEqual([
    ['img', '雷'],
    ['img', '虚数']
  ]);
  await expect(weaknesses.locator('.semantic-icon-label__text')).toHaveCount(0);
  await expect(weaknesses.locator('[data-monochrome-icon]')).toHaveCount(await weaknesses.count());
  await expect(weaknesses.first().locator('[data-monochrome-icon]')).toHaveCSS(
    'mask-image',
    /elements\//
  );
  await expect(enemy.locator('[data-endgame-speed]')).toHaveText('120');
  await expect(enemy.locator('[data-endgame-toughness]')).toHaveText('30');
});

test('四种 Endgame 模式的统一敌方卡使用整卡链接并显示可访问的弱点图标', async ({ page }) => {
  for (const url of [
    '/endgame/moc/1034/?encounter=5312',
    '/endgame/pf/2025/?encounter=20254',
    '/endgame/as/3020/?encounter=30204',
    '/endgame/aa/8/?encounter=804%3Ahard'
  ]) {
    await page.goto(url);
    const card = page.locator('[data-endgame-enemy-card]').first();
    const templateId = await card.getAttribute('data-template-id');
    const monsterId = await card.getAttribute('data-monster-id');
    expect(templateId).not.toBeNull();
    expect(monsterId).not.toBeNull();
    expect(await card.evaluate((element) => element.tagName)).toBe('ARTICLE');
    await expect(card.locator('[data-endgame-enemy-link]')).toHaveAttribute(
      'href',
      `/enemies/${templateId}/?monster=${monsterId}`
    );
    await expect(card.locator('a')).toHaveCount(1);
    await expect(card.locator('a button')).toHaveCount(0);
    const weaknesses = page.locator(
      '[data-endgame-enemy-card] .endgame-weaknesses [data-icon-kind="element"]'
    );
    expect(await weaknesses.count()).toBeGreaterThan(0);
    await expect(weaknesses.locator('.semantic-icon-label__text')).toHaveCount(0);
    await expect(weaknesses.locator('[data-monochrome-icon]')).toHaveCount(
      await weaknesses.count()
    );
    await expect(weaknesses.first().locator('[data-monochrome-icon]')).toHaveCSS(
      'mask-image',
      /elements\//
    );
    expect(
      await weaknesses.evaluateAll((items) =>
        items.every(
          (item) => item.getAttribute('role') === 'img' && !!item.getAttribute('aria-label')
        )
      )
    ).toBe(true);
  }
});

test('Endgame 敌方卡保留原生链接的点击、键盘与新标签页行为', async ({ page, context }) => {
  const sourceUrl = '/endgame/moc/1034/?encounter=5312';
  await page.goto(sourceUrl);
  let card = page.locator('[data-endgame-enemy-card]').first();
  const href = await card.locator('[data-endgame-enemy-link]').getAttribute('href');
  expect(href).toMatch(/^\/enemies\/\d+\/\?monster=\d+$/);
  const target = new URL(href!, page.url());
  expect(target.searchParams.get('monster')).toBe(await card.getAttribute('data-monster-id'));
  await expect(card).toHaveCSS('cursor', 'pointer');
  expect(
    await card
      .locator('[data-endgame-enemy-link]')
      .evaluate((element) => (element as HTMLElement).tabIndex)
  ).toBe(0);

  await card.locator('[data-endgame-enemy-link]').focus();
  await expect(card.locator('[data-endgame-enemy-link]')).toBeFocused();
  expect(await card.evaluate((element) => getComputedStyle(element).boxShadow)).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(target.href);
  await expect(
    page.locator(`[data-selected-monster="${target.searchParams.get('monster')}"]`)
  ).toBeVisible();

  await page.goto(sourceUrl);
  card = page.locator('[data-endgame-enemy-card]').first();
  await card.click();
  await expect(page).toHaveURL(target.href);

  await page.goto(sourceUrl);
  card = page.locator('[data-endgame-enemy-card]').first();
  const newPagePromise = context.waitForEvent('page');
  await card.click({ modifiers: ['ControlOrMeta'] });
  const newPage = await newPagePromise;
  await newPage.bringToFront();
  await newPage.waitForURL(new URL(href!, page.url()).href, { waitUntil: 'domcontentloaded' });
  await expect(newPage).toHaveURL(target.href);
  await newPage.close();
});

test('AS 多阶段生命值显示完整整数、阶段数和属性图标', async ({ page }) => {
  await page.goto('/endgame/as/3019/?encounter=30194#battle-2');
  const boss = page.locator('[data-monster-id="401401304"]');
  await expect(boss).toBeVisible();
  await expect(boss.locator('[data-endgame-hp]')).toHaveText('14,628,489 × 2');
  await expect(boss.locator('[data-endgame-hp]')).not.toHaveText(/[KMB]/);
  const weaknesses = boss.locator('.endgame-weaknesses [data-icon-kind="element"]');
  await expect(weaknesses).toHaveCount(4);
  await expect(weaknesses.first().locator('img')).toHaveAttribute(
    'src',
    /generated-assets\/elements\/.+\.png/
  );
  await expect(weaknesses.locator('.semantic-icon-label__text')).toHaveCount(0);
  await expect(weaknesses.locator('[data-monochrome-icon]')).toHaveCount(await weaknesses.count());
  await expect(weaknesses.first().locator('[data-monochrome-icon]')).toHaveCSS(
    'mask-image',
    /elements\//
  );
  expect(
    await weaknesses.evaluateAll((items) =>
      items.map((item) => [item.getAttribute('role'), item.getAttribute('aria-label')])
    )
  ).toEqual([
    ['img', '火'],
    ['img', '冰'],
    ['img', '雷'],
    ['img', '量子']
  ]);
  await expect(boss.locator('.hp-mechanics, .toughness-mechanics')).toHaveCount(0);
});

test('遗忘冽风难度 4 使用本地海报立绘和精确战斗属性', async ({ page }) => {
  const failedImages: string[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() === 'image' && response.status() >= 400)
      failedImages.push(response.url());
  });
  await page.goto('/endgame/as/3018/?encounter=30184');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[data-battle-slot]')).toHaveCount(3);
  const expectations = [
    ['406401204', '7,259,250 × 2', '120 × 8', '190'],
    ['100401404', '6,874,290 × 2', '100', '172'],
    ['100402604', '3,299,659', '200', '165'],
    ['403401304', '6,775,300 × 2', '300 × 2', '174']
  ] as const;
  for (const [monsterId, hp, toughness, speed] of expectations) {
    const card = page.locator(`[data-monster-id="${monsterId}"]`);
    await expect(card).toBeVisible();
    await expect(card.locator('[data-enemy-portrait]')).toHaveAttribute(
      'src',
      /generated-assets\/enemies\/icons\/Monster_\d+\.webp/
    );
    await expect(card.locator('[data-endgame-hp]')).toHaveText(hp);
    await expect(card.locator('[data-endgame-toughness]')).toHaveText(toughness);
    await expect(card.locator('[data-endgame-speed]')).toHaveText(speed);
  }
  expect(failedImages).toEqual([]);
});

test('兵锋骑士难度 4 显示玩家侧韧性且不显示机制弹窗', async ({ page }) => {
  await page.goto('/endgame/as/3019/?encounter=30194');
  for (const [monsterId, toughness] of [
    ['302401304', '300'],
    ['401401304', '480'],
    ['300402104', '190']
  ] as const) {
    const card = page.locator(`[data-monster-id="${monsterId}"]`);
    await expect(card.locator('[data-endgame-toughness]')).toHaveText(toughness);
    await expect(
      card.locator('[aria-haspopup="dialog"]:not([data-endgame-summon-trigger])')
    ).toHaveCount(0);
  }
  await expect(page.locator('.hp-mechanics, .toughness-mechanics')).toHaveCount(0);
});

test('敌人立绘请求失败时保留完整数据并显示中性降级', async ({ page }) => {
  await page.goto('/endgame/as/3018/?encounter=30184');
  const card = page.locator('[data-monster-id="406401204"]');
  const portrait = card.locator('[data-enemy-portrait]');
  await expect(portrait).toBeVisible();
  const artworkBefore = await card.locator('.endgame-enemy__artwork').boundingBox();
  await portrait.evaluate((image) => image.dispatchEvent(new Event('error')));
  await expect(card.locator('[data-enemy-portrait]')).toHaveCount(0);
  await expect(card.locator('[data-image-fallback]')).toBeVisible();
  const artworkAfter = await card.locator('.endgame-enemy__artwork').boundingBox();
  expect(artworkAfter?.height).toBe(artworkBefore?.height);
  await expect(card.locator('[data-endgame-hp]')).toHaveText('7,259,250 × 2');
});

for (const prefix of ['', '/en']) {
  test(`AA 王棋普通和绝境使用实际 spawned occurrence ${prefix || 'zh-CN'}`, async ({ page }) => {
    await page.goto(`${prefix}/endgame/aa/8/?encounter=804%3Ahard`);
    await expect(page.locator('[data-monster-id="501403002"]')).toBeVisible();
    await expect(page.locator('[data-monster-id="5014030"]')).toHaveCount(0);
    await expect(page.locator('[data-monster-id="501403002"] [data-endgame-hp]')).toHaveText(
      '63,467,351 × 2'
    );

    await selectLocalNode(page, '804:normal');
    await expect(page).toHaveURL(/encounter=804%3Anormal/);
    await expect(page.locator('[data-monster-id="501403002"] [data-endgame-hp]')).toHaveText(
      '16,660,180 × 2'
    );
    await page.goBack();
    await expect(page).toHaveURL(/encounter=804%3Ahard/);
    await expect(page.locator('.endgame-local-nav a[aria-current="page"]')).toHaveAttribute(
      'href',
      '?encounter=804%3Ahard'
    );
    await expect(page.locator('[data-monster-id="501403002"] [data-endgame-hp]')).toHaveText(
      '63,467,351 × 2'
    );
    await page.goForward();
    await expect(page).toHaveURL(/encounter=804%3Anormal/);
    await expect(page.locator('.endgame-local-nav a[aria-current="page"]')).toHaveAttribute(
      'href',
      '?encounter=804%3Anormal'
    );
    await expect(page.locator('[data-monster-id="501403002"] [data-endgame-hp]')).toHaveText(
      '16,660,180 × 2'
    );
  });
}

test('Endgame 窄屏 Select 支持键盘、焦点返回和节点历史', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/endgame/moc/1034/?encounter=5312');
  await expect(page.locator('.site-shell')).toHaveAttribute('data-app-ready', 'true');
  const modeNav = page.locator('.endgame-mode-switcher__island');
  const modeNavLayout = await modeNav.evaluate((element) => ({
    display: getComputedStyle(element).display,
    flexWrap: getComputedStyle(element).flexWrap,
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth
  }));
  expect(modeNavLayout).toMatchObject({ display: 'flex', flexWrap: 'nowrap' });
  expect(modeNavLayout.scrollWidth).toBeGreaterThan(modeNavLayout.clientWidth);
  await expect(page.locator('.endgame-local-nav')).toBeHidden();

  const trigger = page.getByRole('combobox').and(page.locator('.endgame-local-nav-trigger'));
  await expect(trigger).toBeVisible();
  if (isMobile) await trigger.tap();
  else await trigger.press('Enter');
  const menu = page.getByRole('listbox');
  await expect(menu).toBeVisible();
  const current = menu.getByRole('option', { selected: true });
  await expect(current).toHaveAttribute('data-value', '5312');
  await expect(trigger).toHaveAttribute(
    'aria-activedescendant',
    (await current.getAttribute('id'))!
  );
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await page.mouse.click(1, 1);
  await expect(menu).toBeHidden();

  await trigger.click();
  if (isMobile) await menu.getByRole('option').and(page.locator('[data-value="5311"]')).tap();
  else {
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
  }
  await expect(page).toHaveURL('/endgame/moc/1034/?encounter=5311');
  await expect(menu).toBeHidden();
  await expect(page.locator('.endgame-local-nav-trigger')).toBeVisible();
  await expect(page.locator('.endgame-local-nav a[aria-current="page"]')).toHaveAttribute(
    'href',
    '?encounter=5311'
  );
  await page.goBack();
  await expect(page).toHaveURL('/endgame/moc/1034/?encounter=5312');
  await page.goForward();
  await page.reload();
  await trigger.click();
  await expect(menu.getByRole('option', { selected: true })).toHaveAttribute('data-value', '5311');
  await page.keyboard.press('Escape');

  const columns = await page
    .locator('.moc-node-list')
    .evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length);
  expect(columns).toBe(1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(1);
});

test('Endgame AA 跨 1080px 断点保留分组和当前节点', async ({ page }) => {
  await page.setViewportSize({ width: 1080, height: 800 });
  await page.addInitScript(() => localStorage.setItem('hsr-database-theme', 'light'));
  await page.goto('/en/endgame/aa/8/?encounter=804%3Anormal');
  const trigger = page.locator('.endgame-local-nav-trigger');
  const rail = page.locator('.endgame-local-nav');
  const menu = page.getByRole('listbox');
  await expect(rail).toBeHidden();
  await trigger.click();
  await expect(menu).toHaveCSS('color-scheme', 'light');
  await expect(menu.getByRole('group')).toHaveCount(2);
  await expect(menu.getByRole('option', { selected: true })).toHaveAttribute(
    'data-value',
    '804:normal'
  );
  await page.setViewportSize({ width: 1081, height: 800 });
  await expect(trigger).toHaveCount(0);
  await expect(menu).toHaveCount(0);
  await expect(rail.locator('a[aria-current="page"]')).toHaveAttribute(
    'href',
    '?encounter=804%3Anormal'
  );
  await page.setViewportSize({ width: 1080, height: 800 });
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(rail).toBeHidden();
});
