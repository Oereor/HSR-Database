import { readFileSync } from 'node:fs';
import { nodeKey } from './occurrence-support';
import { expect, test } from '@playwright/test';
import {
  endgameOccurrenceLocatorKey,
  type EndgameOccurrenceShard,
  type GlobalSearchIndex
} from '../../src/lib/domain/search-index';
import { normalizeSearchLabel } from '../../src/lib/search/normalization';
import {
  DEFAULT_TRAILBLAZER_GENDER,
  isVisibleStaticCharacter
} from '../../src/lib/domain/trailblazer';

const index = JSON.parse(
  readFileSync('static/generated/zh-CN/search.json', 'utf8')
) as GlobalSearchIndex;
const endgameTarget = index.endgameTargets.find((target) => target.id === '4064012')!;
const endgameCount = endgameTarget.occurrences.length;
function readShard(id: string): EndgameOccurrenceShard {
  return JSON.parse(readFileSync('build/generated/zh-CN/endgame-occurrences/' + id, 'utf8'));
}
function asPeriodNames(shard: EndgameOccurrenceShard) {
  return shard.periods
    .map(({ period }) => period)
    .sort(
      (a, b) =>
        (b.schedule?.begin ?? '').localeCompare(a.schedule?.begin ?? '') || b.groupId - a.groupId
    )
    .map(({ name }) => name);
}
const enemyWindowCount = index.documents.filter(
  (doc) =>
    doc.target.kind === 'enemy' &&
    [doc.canonicalName, ...doc.officialAliases, ...doc.playerAliases].some((name) =>
      normalizeSearchLabel(name).includes('的')
    )
).length;
// Human aliases can legitimately add characters to the two official March forms.
const marchMatches = index.documents.flatMap((doc) =>
  doc.target.kind === 'character' &&
  [doc.canonicalName, ...doc.officialAliases, ...doc.playerAliases].some((name) =>
    normalizeSearchLabel(name).includes('三月七')
  )
    ? [{ id: doc.target.id, name: doc.canonicalName }]
    : []
);

test('公开 ID 在全局和四类目录可用，目录筛选和排序继续生效', async ({ page }) => {
  for (const [kind, path] of [
    ['character', 'characters'],
    ['light-cone', 'light-cones'],
    ['relic', 'relics'],
    ['enemy', 'enemies']
  ] as const) {
    const id = index.documents.find(({ target }) => target.kind === kind)!.target.id;
    const href = `/${path}/${id}/${kind === 'enemy' ? `?monster=${id}` : ''}`;
    for (const url of [`/search/?q=${id}`, `/${path}/?q=${id}&sort=name`]) {
      await page.goto(url);
      const card = page.locator(`a.entity-overview-card[href="${href}"]`);
      await expect(card).toBeVisible();
      if (kind === 'enemy')
        await expect(card.locator(`[data-matched-monster="${id}"]`)).toBeVisible();
    }
  }

  const characters = JSON.parse(
    readFileSync('src/lib/generated/views/zh-CN/catalogs/characters.json', 'utf8')
  ) as Array<{ id: string; path: string }>;
  const selected = characters[0];
  const otherPath = characters.find(({ path }) => path !== selected.path)!.path;
  await page.goto(`/characters/?q=${selected.id}&path=${otherPath}&sort=id`);
  const input = page.locator('#character-search-input');
  await expect(input).toHaveValue(selected.id);
  const target = page.locator(`a.entity-overview-card[href="/characters/${selected.id}/"]`);
  await expect(target).toHaveCount(0);
  await page.goto(`/characters/?q=${selected.id}&path=${selected.path}&sort=id`);
  await expect(target).toBeVisible();
});

test('Search V2 exact 和 partial 共存，别名不进入 cards，清空后可重新搜索', async ({ page }) => {
  await page.goto('/search/?q=丹恒');
  const cards = page.locator('a.entity-overview-card');
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toHaveAttribute('href', '/characters/1002/');
  await expect(page.locator('a[href="/characters/1213/"]')).toBeVisible();
  const input = page.locator('#search-page-query');
  await input.fill('三月七');
  await input.press('Enter');
  await expect(cards).toHaveCount(marchMatches.length);
  for (const match of marchMatches) {
    const card = page.locator(`a.entity-overview-card[href="/characters/${match.id}/"]`);
    await expect(card).toContainText(match.name);
    if (!match.name.includes('三月七')) await expect(card).not.toContainText('三月七');
  }
  await input.fill('');
  await input.press('Enter');
  await expect(page.locator('.search-start')).toBeVisible();
  await input.fill('丹恒饮月');
  await input.press('Enter');
  await expect(cards).toHaveCount(1);
  await expect(cards).toHaveAttribute('href', '/characters/1213/');
});

test('Search V2 分片失败保留普通结果并可在下一次提交重试', async ({ page }) => {
  let requests = 0;
  await page.route('**/generated/zh-CN/endgame-occurrences/**', async (route) => {
    requests += 1;
    if (requests === 1) await route.fulfill({ status: 503, body: 'unavailable' });
    else await route.continue();
  });
  await page.goto('/search/?q=迷惘之渊的裁定者');
  await expect(page.locator('.search-data-unavailable')).not.toHaveText('');
  await expect(page.locator('a.entity-overview-card[href="/enemies/4064012/"]')).toBeVisible();
  await expect(page.locator('.empty-state')).toHaveCount(0);
  const input = page.locator('#search-page-query');
  await input.fill('锋镝');
  await input.press('Enter');
  await expect(page.locator('a[href="/light-cones/20000/"]')).toBeVisible();
  await input.fill('迷惘之渊的裁定者');
  await input.press('Enter');
  await expect(page.locator('[data-endgame-enemy-card]')).toHaveCount(endgameCount);
  await expect(page.locator('.search-data-unavailable')).toHaveCount(0);
  expect(requests).toBe(2);
});

test('Search V2 初始化异常显示资料不可用，不误报无结果', async ({ page }) => {
  const diagnostics: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') diagnostics.push(message.text());
  });
  await page.route('**/search/?*', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    expect(body).toContain('searchIndex:{schemaVersion:3,normalizationVersion:1');
    await route.fulfill({
      response,
      body: body.replace(
        'searchIndex:{schemaVersion:3,normalizationVersion:1',
        'searchIndex:{schemaVersion:999,normalizationVersion:1'
      )
    });
  });
  await page.goto('/search/?q=三月七');
  await expect(page.locator('.search-data-unavailable')).not.toHaveText('');
  await expect(page.locator('.empty-state')).toHaveCount(0);
  expect(diagnostics.length).toBeGreaterThan(0);
});

test('Search V2 长结果按完整节点展开并保留四种模式的全部出场', async ({ page }) => {
  test.setTimeout(90_000);
  // Multiple pages of nodes across all four modes, including repeated waves.
  const query = '兽';
  const ordinary = index.documents.filter(
    (doc) =>
      doc.target.kind !== 'endgame' &&
      (doc.target.kind !== 'character' ||
        isVisibleStaticCharacter(doc.target.id, DEFAULT_TRAILBLAZER_GENDER)) &&
      [doc.canonicalName, ...doc.officialAliases, ...doc.playerAliases].some((name) =>
        normalizeSearchLabel(name).includes(query)
      )
  );
  const buckets = index.endgameTargets.filter((entry) =>
    normalizeSearchLabel(entry.name).includes(query)
  );
  await page.goto(`/search/?q=${query}`);
  const results = page.locator('[data-occurrence-results]');
  const nodes = results.locator('[data-occurrence-node]');
  const expected = new Map<string, number[]>();
  for (const target of buckets) {
    for (const ref of target.occurrences) {
      const key = nodeKey(ref);
      const ids = expected.get(key) ?? [];
      ids.push(ref.locator.monsterId);
      expected.set(key, ids);
    }
  }
  await expect(nodes).toHaveCount(10);
  await expect(results.locator('[data-search-total]')).toHaveAttribute(
    'data-search-total',
    String(expected.size)
  );
  const more = results.locator('.search-result-window button');
  for (let shown = 10; shown < expected.size; shown += 10) {
    await more.click();
    await expect(nodes).toHaveCount(Math.min(shown + 10, expected.size));
  }
  await expect(more).toHaveCount(0);
  const actual = await nodes.evaluateAll((items) =>
    items.map((node) => ({
      key: node.getAttribute('data-occurrence-node')!,
      ids: Array.from(node.querySelectorAll('[data-endgame-enemy-card]'), (card) =>
        Number(card.getAttribute('data-monster-id'))
      )
    }))
  );
  expect(actual.map(({ key }) => key).sort()).toEqual([...expected.keys()].sort());
  for (const { key, ids } of actual) expect(ids.sort()).toEqual(expected.get(key)!.sort());
  for (const section of await page.locator('.search-result-section').all()) {
    const more = section.locator('.search-result-window > button');
    while (await more.count()) await more.first().click();
  }
  await expect(page.locator('a.entity-overview-card')).toHaveCount(ordinary.length);
  await expect(page.locator('[data-endgame-enemy-card]')).toHaveCount(
    buckets.reduce((total, entry) => total + entry.occurrences.length, 0)
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
  ).toBeLessThanOrEqual(1);
});

test('Search V2 普通类别窗口保留第 101 条之后的结果，换查询后重置', async ({ page }) => {
  await page.goto('/search/?q=的');
  const section = page.locator('section[aria-labelledby="search-results-enemies"]');
  await expect(section.locator('a.entity-overview-card')).toHaveCount(100);
  await expect(section.locator('[data-search-total]')).toHaveAttribute(
    'data-search-total',
    String(enemyWindowCount)
  );
  await section.locator('.search-result-window > button').click();
  await expect(section.locator('a.entity-overview-card')).toHaveCount(enemyWindowCount);
  await expect(section.locator('.search-result-window > button')).toHaveCount(0);
  const input = page.locator('#search-page-query');
  await input.fill('三月七');
  await input.press('Enter');
  await expect(page.locator('a.entity-overview-card')).toHaveCount(marchMatches.length);
  await page.goBack();
  await expect(section.locator('a.entity-overview-card')).toHaveCount(100);
});

test('全局搜索只包含保留的简中领域', async ({ page }) => {
  await page.goto('/search/?q=三月七');
  const hero = page.locator('.overview-hero');
  await expect(hero.locator('h1')).toBeVisible();
  await expect(page.locator('a[href="/characters/1001/"]')).toBeVisible();
  await expect(page.locator('#search-page-query')).toBeVisible();
});

test('全局搜索以提交同步 URL，并支持刷新与前进后退', async ({ page }) => {
  await page.goto('/search/?q=三月七');
  const input = page.locator('#search-page-query');
  await expect(page.locator('a[href="/characters/1001/"]')).toBeVisible();
  await input.fill('锋镝');
  await expect(page).toHaveURL(/q=%E4%B8%89%E6%9C%88%E4%B8%83/);
  await expect(page.locator('a[href="/characters/1001/"]')).toBeVisible();
  await expect(page.locator('a[href="/light-cones/20000/"]')).toHaveCount(0);
  await input.press('Enter');
  await expect(page).toHaveURL(/q=%E9%94%8B%E9%95%9D/);
  await expect(page.locator('a[href="/light-cones/20000/"]')).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(/q=%E4%B8%89%E6%9C%88%E4%B8%83/);
  await expect(input).toHaveValue('三月七');
  await expect(page.locator('a[href="/characters/1001/"]')).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/q=%E9%94%8B%E9%95%9D/);
  await page.reload();
  await expect(input).toHaveValue('锋镝');
  await expect(page.locator('a[href="/light-cones/20000/"]')).toBeVisible();

  await input.fill('');
  await input.press('Enter');
  await expect(page).toHaveURL(/\/search\/$/);
  await expect(page.locator('.search-start')).toBeVisible();
});

test('全局搜索复用四类 Overview cards，并隐藏空类别', async ({ page }) => {
  for (const [query, href, assertion] of [
    ['卡芙卡', '/characters/1005/', 'character'],
    ['锋镝', '/light-cones/20000/', 'light-cone'],
    ['云无留迹的过客', '/relics/101/', 'relic'],
    ['银鬃尉官', '/enemies/1003010/', 'enemy']
  ] as const) {
    await page.goto(`/search/?q=${encodeURIComponent(query)}`);
    const card = page.locator(`a.entity-overview-card[href="${href}"]`);
    await expect(card).toBeVisible();
    await expect(card).toHaveClass(/entity-overview-card/);
    if (assertion === 'character') {
      await expect(card.locator('.rarity-stars')).toBeVisible();
      await expect(card.locator('[data-icon-kind="path"]')).toBeVisible();
      await expect(card.locator('[data-icon-kind="element"]')).toBeVisible();
    } else if (assertion === 'light-cone') {
      await expect(card.locator('.rarity-stars')).toBeVisible();
      await expect(card.locator('[data-icon-kind="path"]')).toBeVisible();
      await expect(card.locator('[data-icon-kind="element"]')).toHaveCount(0);
    } else if (assertion === 'relic') {
      await expect(card).toHaveAttribute('data-card-size', 'compact');
      await expect(card).toHaveAttribute('data-media-presentation', 'icon');
      await expect(card.locator('.entity-overview-card__overlay')).not.toHaveText('');
    } else {
      await expect(card.locator('.enemy-weakness-group')).toBeVisible();
    }
  }

  await page.goto('/search/?q=卡芙卡');
  await expect(page.locator('section[aria-labelledby="search-results-characters"]')).toBeVisible();
  await expect(page.locator('section[aria-labelledby="search-results-enemies"]')).toBeVisible();
  await expect(page.locator('section[aria-labelledby="search-results-light-cones"]')).toHaveCount(
    0
  );
  await expect(page.locator('section[aria-labelledby="search-results-relics"]')).toHaveCount(0);
  await expect(page.locator('section[aria-labelledby="search-results-endgame"]')).toBeVisible();

  await page.goto('/search/?q=完全不存在的词');
  const empty = page.locator('main section[aria-live="polite"]');
  await expect(empty).toBeVisible();
  await expect(empty.getByRole('heading', { level: 2 })).not.toBeEmpty();
  await expect(page.locator('.search-result-section')).toHaveCount(0);
});

test('全局搜索按模式与赛期展示真实 Endgame enemy occurrences', async ({ page }) => {
  await page.goto(`/search?q=${encodeURIComponent('迷惘之渊的裁定者')}`);
  const endgame = page.locator('section[aria-labelledby="search-results-endgame"]');
  await expect(endgame.locator('#search-results-endgame')).toBeVisible();
  const nodes = endgame.locator('[data-occurrence-node]');
  await expect(nodes).toHaveCount(new Set(endgameTarget.occurrences.map(nodeKey)).size);
  await expect(
    endgame.locator('[data-occurrence-mode]:not([data-occurrence-mode="as"])')
  ).toHaveCount(0);
  await expect(nodes.first().locator('[data-occurrence-segment="mode"]')).toBeVisible();
  await expect(nodes.first().locator('[data-occurrence-segment="encounter"]')).toHaveText(/01$/);
  const endgameShard = readShard(endgameTarget.id);
  const endgameLevels = endgameTarget.occurrences.map(({ locator }) =>
    String(endgameShard.occurrences[endgameOccurrenceLocatorKey(locator)].level)
  );
  const displayedPeriods = async () => [
    ...new Set(
      (await nodes.locator('[data-occurrence-segment="period"]').allTextContents()).map((name) =>
        name.trim()
      )
    )
  ];
  expect(await displayedPeriods()).toEqual(asPeriodNames(endgameShard));
  const cards = endgame.locator('[data-endgame-enemy-card]');
  await expect(cards).toHaveCount(endgameCount);
  expect(
    await cards.evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-endgame-enemy-level'))
    )
  ).toEqual(endgameLevels);
  await expect(cards.locator('[data-enemy-portrait]')).toHaveCount(endgameCount);
  await expect(cards.locator('[data-endgame-hp]')).toHaveCount(endgameCount);
  await expect(cards.locator('[data-endgame-speed]')).toHaveCount(endgameCount);
  await expect(cards.locator('[data-endgame-toughness]')).toHaveCount(endgameCount);
  await expect(cards.locator('.endgame-weaknesses')).toHaveCount(endgameCount);
  await expect(
    cards.locator('[data-endgame-enemy-link][href^="/enemies/4064012/?monster="]')
  ).toHaveCount(endgameCount);
  await expect(page.locator('a.entity-overview-card[href="/enemies/4064012/"]')).toBeVisible();

  await page.goto(`/search?q=${encodeURIComponent('末日歧途的盗火者')}`);
  const nextTarget = index.endgameTargets.find((target) => target.name === '末日歧途的盗火者')!;
  await expect(nodes).toHaveCount(new Set(nextTarget.occurrences.map(nodeKey)).size);
  expect(await displayedPeriods()).toEqual(asPeriodNames(readShard(nextTarget.id)));
  await expect(page.locator('[data-endgame-enemy-card]')).toHaveCount(
    nextTarget.occurrences.length
  );
});

test('全局搜索不把赛期名称当作 Endgame 实体', async ({ page }) => {
  await page.goto(`/search?q=${encodeURIComponent('邓恩')}`);
  await expect(page.locator('a.entity-overview-card[href="/enemies/1003014/"]')).toBeVisible();
  await expect(page.locator('section[aria-labelledby="search-results-endgame"]')).toHaveCount(0);

  await page.goto(`/search?q=${encodeURIComponent('遗忘冽风')}`);
  await expect(page.locator('section[aria-labelledby="search-results-endgame"]')).toHaveCount(0);
});

test('全局搜索 Endgame grid 与展开导航在各断点不横向溢出', async ({ page }) => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 900, height: 900 },
    { width: 390, height: 844 }
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(`/search?q=${encodeURIComponent('迷惘之渊的裁定者')}`);
    await expect(page.locator('[data-endgame-enemy-card]')).toHaveCount(endgameCount);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
    ).toBeLessThanOrEqual(1);

    await page.locator('[data-slot="sidebar-trigger"]').click();
    const navigator = page.locator(
      viewport.width < 768 ? '#primary-navigator-pane' : '[data-slot="sidebar-container"]'
    );
    await expect(navigator).toBeVisible();
    await expect(navigator.locator('#global-search')).toBeVisible();
    expect(
      await navigator.evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)
    ).toBeLessThanOrEqual(1);
    if (viewport.width < 768) {
      await navigator.locator('.navigator-close').click();
      await expect(navigator).toBeHidden();
    } else {
      await page.locator('[data-slot="sidebar-trigger"]').click();
    }
  }
});

test('全局搜索丢弃迟到分片，并在 Back/Forward 中复用分片缓存', async ({ page }) => {
  let shardRequests = 0;
  await page.route('**/generated/zh-CN/endgame-occurrences/**', async (route) => {
    shardRequests += 1;
    await new Promise((resolve) => setTimeout(resolve, 250));
    await route.continue();
  });
  await page.goto('/search/');
  const input = page.locator('#search-page-query');
  await input.fill('迷惘之渊的裁定者');
  await input.press('Enter');
  await expect(page).toHaveURL(/q=/);
  await input.fill('完全不存在的词');
  await input.press('Enter');
  await expect(page.locator('.search-empty')).toBeVisible();
  await page.waitForTimeout(350);
  await expect(page.locator('section[aria-labelledby="search-results-endgame"]')).toHaveCount(0);

  await page.goBack();
  await expect(page.locator('[data-endgame-enemy-card]')).toHaveCount(endgameCount);
  expect(shardRequests).toBe(1);
  await page.goForward();
  await expect(page.locator('.search-empty')).toHaveCount(1);
});

test('Endgame 搜索单卡、多卡与不足一行均固定卡宽并从左排列', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto(`/search?q=${encodeURIComponent('浮烟')}`);
  const singleGrid = page.locator('[data-enemy-grid]').first();
  const singleCard = singleGrid.locator('[data-endgame-enemy-card]');
  await expect(singleCard).toHaveCount(1);
  const [singleGridBox, singleCardBox] = await Promise.all([
    singleGrid.boundingBox(),
    singleCard.boundingBox()
  ]);
  expect(singleCardBox?.width).toBeLessThanOrEqual(260);
  expect(Math.abs((singleCardBox?.x ?? 0) - (singleGridBox?.x ?? 0))).toBeLessThanOrEqual(1);

  await page.goto(`/search?q=${encodeURIComponent('迷惘之渊的裁定者')}`);
  const cards = page.locator('[data-endgame-enemy-card]');
  await expect(cards).toHaveCount(endgameCount);
  const boxes = await cards.evaluateAll((items) =>
    items.map((item) => {
      const box = item.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width };
    })
  );
  expect(new Set(boxes.map(({ width }) => Math.round(width))).size).toBe(1);
  const rows = new Map<number, typeof boxes>();
  for (const box of boxes)
    rows.set(Math.round(box.y), [...(rows.get(Math.round(box.y)) ?? []), box]);
  for (const row of rows.values())
    expect(row.map(({ x }) => x)).toEqual([...row.map(({ x }) => x)].sort((a, b) => a - b));
});

test('variant names and exact IDs navigate from aggregated Enemy results', async ({ page }) => {
  await page.goto(`/en/search/?q=${encodeURIComponent('Ice Edge (Illusion)')}`);
  const unique = page.locator(
    'a.entity-overview-card[href="/en/enemies/1002015/?monster=100201501"]'
  );
  await expect(unique).toHaveCount(1);
  await expect(unique.locator('[data-matched-monster="100201501"]')).toBeVisible();
  await unique.click();
  await expect(page.locator('[data-selected-monster="100201501"]')).toBeVisible();

  for (const path of ['/enemies/', '/search/']) {
    await page.goto(`${path}?q=100201506`);
    const exact = page.locator(
      'a.entity-overview-card[href="/enemies/1002015/?monster=100201506"]'
    );
    await expect(exact).toHaveCount(1);
    await expect(exact.locator('[data-matched-monster="100201506"]')).toBeVisible();
  }

  await page.goto(`/enemies/?q=${encodeURIComponent('公司安保幻象')}`);
  const tied = page.locator('a.entity-overview-card[href="/enemies/1002015/"]');
  await expect(tied).toHaveCount(1);
  await expect(tied.locator('[data-matched-monster]')).toHaveCount(0);
});

for (const [route, inputId] of [
  ['search', 'search-page-query'],
  ['endgame', 'endgame-search-query']
]) {
  test(`${route} filters only loaded occurrences and keeps the pending query`, async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.endsWith('/search.json') || path.includes('-occurrences/')) requests.push(path);
    });
    await page.goto(`/${route}/?q=金血&keep=one&keep=two`);
    const results = page.locator('[data-occurrence-results]');
    const option = (mode: string) => results.locator(`[data-filter-value="${mode}"]`);
    const input = page.locator('#' + inputId);
    const nodes = results.locator('[data-occurrence-node]');
    await expect(option('all')).toHaveAttribute('aria-pressed', 'true');
    await expect(nodes).toHaveCount(10);
    const initial = [...requests];
    expect(initial.some((path) => path.includes('/endgame-occurrences/'))).toBe(true);
    const ordinary = page.locator('a.entity-overview-card');
    const hrefs = () =>
      ordinary.evaluateAll((cards) => cards.map((card) => card.getAttribute('href')));
    const originalHrefs = await hrefs();
    if (route === 'search') expect(originalHrefs.length).toBeGreaterThan(0);
    await input.fill('4064010');
    await option('as').click();
    await expect(results.locator('[data-occurrence-empty]')).toBeVisible();
    await expect(input).toHaveValue('4064010');
    expect(await hrefs()).toEqual(originalHrefs);
    await option('pf').click();
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.getAll('mode').join() === 'pf,as' &&
        url.searchParams.getAll('keep').join() === 'one,two' &&
        url.searchParams.get('q') === '金血'
    );
    const pf = results.locator('[data-occurrence-encounter="20234"]');
    await expect(pf.locator('[data-occurrence-segment="mode"]')).toBeVisible();
    const wave = pf.locator('[data-occurrence-wave="3"]');
    await expect(wave.locator('[data-enemy-grid]')).toHaveCount(1);
    const cards = wave.locator('[data-endgame-enemy-card]');
    await expect(cards.locator('[data-endgame-enemy-link]')).toHaveCount(3);
    expect(
      new Set(
        await cards.evaluateAll((items) =>
          items.map((item) => item.getAttribute('data-monster-id'))
        )
      ).size
    ).toBe(3);
    await option('moc').click();
    await option('aa').click();
    await expect(page).toHaveURL(
      (url) => url.searchParams.getAll('mode').join() === 'moc,pf,as,aa'
    );
    await expect(option('all')).toHaveAttribute('aria-pressed', 'false');
    const moc = results.locator('[data-occurrence-encounter="5512"]');
    await expect(moc.locator('h3 a')).toHaveCount(1);
    await expect(
      moc.locator('[data-occurrence-wave="1"] [data-monster-id="4063010"]')
    ).toBeVisible();
    await expect(
      moc.locator('[data-occurrence-wave="2"] [data-monster-id="4064010"]')
    ).toBeVisible();
    expect(requests).toEqual(initial);
    await results.locator('.search-result-window button').click();
    await expect(nodes).toHaveCount(20);
    await input.press('Enter');
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.get('q') === '4064010' &&
        url.searchParams.getAll('mode').join() === 'moc,pf,as,aa' &&
        url.searchParams.getAll('keep').join() === 'one,two'
    );
    await expect(moc.locator('[data-occurrence-position]')).toHaveCount(1);
    await expect(moc.locator('[data-occurrence-wave="2"]')).toBeVisible();
    await page.goBack();
    await expect(input).toHaveValue('金血');
    await expect(nodes).toHaveCount(10);
    await page.reload();
    await expect(option('aa')).toHaveAttribute('aria-pressed', 'true');
    await expect(nodes).toHaveCount(10);
  });
}
