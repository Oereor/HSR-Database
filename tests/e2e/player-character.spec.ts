import { usePlayerPresentationFixtures } from './player-presentation-fixtures.js';
import { readGameLabels } from '../helpers/game-labels';
import { switchLanguage } from '../helpers/language';
import { setSliderValue } from '../helpers/slider';
import { expect, test } from '@playwright/test';

const playerProfile = (uid: string, includeCharacter = true) => ({
  uid,
  nickname: 'Synthetic Player',
  level: 70,
  worldLevel: 6,
  avatar: null,
  signature: '',
  characterCount: includeCharacter ? 1 : 0,
  lightConeCount: 0,
  achievementCount: 0,
  characters: includeCharacter
    ? [
        {
          buildId: 'area:showcase:position:1:order:0',
          characterId: '1304',
          display: { area: 'showcase', position: 1, sourceOrder: 0 },
          progression: { rank: 3, level: 80, promotion: 6, enhanced: false },
          skillTree: [
            { id: '1304001', level: 6 },
            { id: '1304002', level: 10 },
            { id: '1304003', level: 10 },
            { id: '1304004', level: 10 },
            { id: '1304007', level: 1 },
            { id: '1304101', level: 1 },
            { id: '1304102', level: 0 }
          ],
          lightCone: { lightConeId: '23023', rank: 2, level: 70, promotion: 6 },
          relics: [
            {
              type: 1,
              setId: '103',
              level: 15,
              mainAffix: { type: 'HPDelta', display: '705', percent: false },
              subAffixes: [{ type: 'DefenceAddedRatio', display: '8.2%', percent: true, count: 2 }]
            },
            {
              type: 2,
              setId: '103',
              level: 15,
              mainAffix: { type: 'AttackDelta', display: '352', percent: false },
              subAffixes: []
            },
            {
              type: 3,
              setId: '103',
              level: 15,
              mainAffix: { type: 'DefenceAddedRatio', display: '54.0%', percent: true },
              subAffixes: [
                { type: 'DefenceAddedRatio', display: '8.2%', percent: true, count: 2 },
                { type: 'HPDelta', display: '76', percent: false, count: 0 }
              ]
            },
            {
              type: 4,
              setId: '103',
              level: 15,
              mainAffix: { type: 'SpeedDelta', display: '25', percent: false },
              subAffixes: []
            },
            {
              type: 5,
              setId: '310',
              level: 15,
              mainAffix: { type: 'DefenceAddedRatio', display: '43.2%', percent: true },
              subAffixes: []
            },
            {
              type: 6,
              setId: '310',
              level: 15,
              mainAffix: { type: 'DefenceAddedRatio', display: '43.2%', percent: true },
              subAffixes: []
            }
          ],
          stats: [
            {
              field: 'effect_hit',
              percent: true,
              total: '20%'
            },
            {
              field: 'hp',
              percent: false,
              total: '9,677'
            },
            {
              field: 'elation_dmg',
              percent: true,
              total: '40%'
            },
            {
              field: 'sp_rate',
              percent: true,
              total: '24.4%'
            }
          ]
        }
      ]
    : []
});

const heroStats = [
  { field: 'hp', percent: false, total: '5,072' },
  { field: 'atk', percent: false, total: '1,363' },
  { field: 'def', percent: false, total: '1,417' },
  { field: 'spd', percent: false, total: '217' },
  { field: 'crit_rate', percent: true, total: '5.0%' },
  { field: 'crit_dmg', percent: true, total: '50.0%' },
  { field: 'break_dmg', percent: true, total: '18.7%' },
  { field: 'effect_res', percent: true, total: '45.6%' },
  { field: 'sp_rate', percent: true, total: '19.4%' },
  { field: 'heal_rate', percent: true, total: '34.5%' },
  { field: 'unknown_stat', percent: false, total: '42' }
];

test.beforeEach(async ({ page }) => usePlayerPresentationFixtures(page));

test('player Trailblazer retains actual avatar, build and progression over the static preference', async ({
  page
}) => {
  const uid = '100000001';
  const profile = playerProfile(uid);
  const character = profile.characters[0];
  character.characterId = '8001';
  character.skillTree = [];
  await page.route('**/api/player/**', (route) => route.fulfill({ json: profile }));
  const location = `/characters/8001/?uid=${uid}&build=${encodeURIComponent(character.buildId)}#equipment`;
  await page.goto(location);
  await expect(page.locator('.player-context-notice')).toContainText(uid);
  await expect(page.locator('[data-character-portrait="8001"]')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('穹');
  await expect(page.locator('#equipment')).toBeVisible();
  await expect(page.locator('#build-guide, [data-team-id]')).toHaveCount(0);
  await expect(page).toHaveURL(location);
});

const heroProfile = (uid: string, stats = heroStats) => {
  const profile = playerProfile(uid);
  profile.characters[0].stats = stats;
  return profile;
};

for (const prefix of ['', '/en']) {
  test(`detail back navigation: catalog and direct entry ${prefix || 'zh-CN'}`, async ({
    page
  }) => {
    await page.route('**/api/player/**', (route) =>
      route.fulfill({ json: playerProfile('100000001') })
    );
    for (const category of ['characters', 'light-cones']) {
      const catalogHref = `${prefix}/${category}/`;
      await page.goto(catalogHref);
      await expect(page.locator('[data-app-ready]')).toHaveAttribute('data-app-ready', 'true');
      const card = page.locator('a.entity-overview-card').first();
      await expect(card).toBeVisible();
      const detailHref = (await card.getAttribute('href'))!;
      await card.click();
      await expect(page).toHaveURL(detailHref);
      const back = page.locator('.global-breadcrumb a').last();
      await expect(back).toHaveAttribute('href', catalogHref);
      await back.focus();
      await expect(back).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(catalogHref);

      if (category === 'characters') {
        // A catalog link carrying player data still has no Player navigation source.
        await page
          .locator(`a[href="${detailHref}"]`)
          .first()
          .evaluate((link) => {
            link.setAttribute('href', `${link.getAttribute('href')}?uid=100000001`);
          });
        await page.locator(`a[href="${detailHref}?uid=100000001"]`).click();
        await expect(page).toHaveURL(`${detailHref}?uid=100000001`);
        await expect(back).toHaveAttribute('href', catalogHref);
        await expect(page.locator('.player-context-notice')).toContainText('100000001');
        await expect(page.locator('.player-context-notice a')).toHaveCount(0);
      }

      await page.goto(detailHref);
      await expect(page.locator('[data-app-ready]')).toHaveAttribute('data-app-ready', 'true');
      await expect(back).toHaveAttribute('href', catalogHref);
      await page.reload();
      await expect(page.locator('[data-app-ready]')).toHaveAttribute('data-app-ready', 'true');
      await expect(back).toHaveAttribute('href', catalogHref);
    }
  });

  test(`detail back navigation: Player source survives reload and history ${prefix || 'zh-CN'}`, async ({
    page,
    isMobile
  }) => {
    await page.route('**/api/player/**', (route) =>
      route.fulfill({
        json: playerProfile(new URL(route.request().url()).searchParams.get('uid')!)
      })
    );
    const build = 'area:showcase:position:1:order:0';
    const back = page.locator('.player-detail-return a');
    await page.goto(`${prefix}/player/?uid=100000001`);

    for (const uid of ['100000001', '100000002']) {
      if (uid === '100000002') {
        await page.locator('#player-uid-input').fill(uid);
        await page.locator('.player-uid-form button[type="submit"]').click();
      }
      const playerHref = `${prefix}/player/?uid=${uid}`;
      const characterHref = `${prefix}/characters/1304/?uid=${uid}&build=${encodeURIComponent(build)}&from=player`;
      await page.locator(`a[href="${characterHref}"]`).click();
      await expect(back).toHaveAttribute('href', playerHref);
      await expect(back).toContainText(uid);
      await expect(back).toHaveAccessibleName(new RegExp(uid));
      await expect(page.locator('[data-player-stats-panel]')).toBeVisible();
      await expect(page.locator('.player-context-notice')).not.toContainText(uid);
      await page.reload();
      await expect(back).toHaveAttribute('href', playerHref);
      await page.goBack();
      await expect(page).toHaveURL(playerHref);
      await page.goForward();
      await expect(page).toHaveURL(characterHref);
      await expect(back).toHaveAttribute('href', playerHref);
      await back.click();
      await expect(page).toHaveURL(playerHref);
    }

    // A different character entered from the catalog must not reuse either player's source.
    if (isMobile) await page.locator('[data-slot="sidebar-trigger"]').click();
    await page.locator(`a[href="${prefix}/characters/"]:visible`).first().click();
    await expect(page).toHaveURL(`${prefix}/characters/`);
    const ordinaryCard = page
      .locator(`a.entity-overview-card:not([href*="?"]):not([href="${prefix}/characters/1304/"])`)
      .first();
    await expect(ordinaryCard).toBeVisible();
    const ordinaryHref = (await ordinaryCard.getAttribute('href'))!;
    await ordinaryCard.click();
    await expect(page).toHaveURL(ordinaryHref);
    await expect(page.locator('.global-breadcrumb a').last()).toHaveAttribute(
      'href',
      `${prefix}/characters/`
    );
    await page.goBack();
    await expect(page).toHaveURL(`${prefix}/characters/`);
    await page.goForward();
    await expect(page).toHaveURL(ordinaryHref);
    await expect(back).toHaveCount(0);
    await expect(page.locator('.global-breadcrumb a').last()).toHaveAttribute(
      'href',
      `${prefix}/characters/`
    );
  });
}

test('detail back navigation: language switch preserves the Player source and build', async ({
  page
}) => {
  await page.route('**/api/player/**', (route) =>
    route.fulfill({ json: playerProfile('100000001') })
  );
  await page.goto('/player/?uid=100000001');
  const query = '?uid=100000001&build=area%3Ashowcase%3Aposition%3A1%3Aorder%3A0&from=player';
  await page.locator(`a[href="/characters/1304/${query}"]`).click();
  await expect(page).toHaveURL(`/characters/1304/${query}`);
  for (const prefix of ['/en', '']) {
    await switchLanguage(page, prefix ? 'en' : 'zh-CN', `${prefix}/characters/1304/${query}`);
    await expect(page).toHaveURL(`${prefix}/characters/1304/${query}`);
    await expect(page.locator('.player-detail-return a')).toHaveAttribute(
      'href',
      `${prefix}/player/?uid=100000001`
    );
    await expect(page.locator('[data-player-stats-panel]')).toBeVisible();
  }
});

test('the Player return link and section navigation stack below the breadcrumb', async ({
  page
}) => {
  const uid = '100000001';
  await page.route('**/api/player/**', (route) => route.fulfill({ json: playerProfile(uid) }));
  await page.goto(`/en/characters/1304/?uid=${uid}&from=player`);
  await expect(page.locator('[data-player-stats-panel]')).toBeVisible();
  await page.locator('.section-nav a[href="#traces"]').click();
  await expect(page).toHaveURL(/#traces$/);

  await expect
    .poll(() =>
      page.evaluate(() => {
        const breadcrumb = document.querySelector('.global-breadcrumb')!.getBoundingClientRect();
        const back = document.querySelector('.player-detail-return')!.getBoundingClientRect();
        const nav = document.querySelector('.section-nav')!.getBoundingClientRect();
        const section = document.getElementById('traces')!.getBoundingClientRect();
        return (
          Math.abs(back.top - breadcrumb.bottom) <= 1 &&
          Math.abs(nav.top - back.bottom) <= 1 &&
          section.top >= nav.bottom &&
          section.top - nav.bottom < 32
        );
      })
    )
    .toBe(true);
});

for (const prefix of ['', '/en']) {
  test(`Player Hero stats reflow by available width in ${prefix ? 'en' : 'zh-CN'}`, async ({
    page
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/player/**', (route) =>
      route.fulfill({ json: heroProfile('100000001') })
    );
    await page.goto(`${prefix}/characters/1304/?uid=100000001`);
    const panel = page.locator('[data-player-stats-panel]');
    const pane = page.locator('.hero-basic-data-pane');
    const grid = panel.locator('.player-stats-grid');
    const groups = grid.locator('dl[data-player-stat-column]');
    await expect(groups).toHaveCount(2);
    await expect(groups.first()).toHaveAttribute('data-player-stat-column', 'primary');
    await expect(groups.last()).toHaveAttribute('data-player-stat-column', 'other');
    await expect(panel.getByRole('slider')).toBeDisabled();
    await expect(panel.locator('.skill-effect-tag')).not.toBeEmpty();
    await expect(panel.locator('.stat-level-control > .skill-level-control')).toHaveCSS(
      'border-top-width',
      '0px'
    );
    await expect(panel.locator('[data-player-stat="sp_rate"] dd')).toHaveText('119.4%');
    await expect(panel.locator('[data-player-stat="unknown_stat"] dt')).toHaveText('unknown_stat');
    await expect(panel.locator('[data-player-stat="unknown_stat"] img')).toHaveCount(0);
    expect(
      await panel
        .locator('[data-player-stat]')
        .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-player-stat')))
    ).toEqual(heroStats.map((stat) => stat.field));

    for (const width of [1600, 1440, 1280, 1024, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      const expectedColumns = width === 1280 || width === 390 ? 1 : 2;
      await expect
        .poll(() =>
          grid.evaluate(
            (element) => getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length
          )
        )
        .toBe(expectedColumns);
      await expect(grid).toHaveCSS('gap', '16px');
      await expect(grid).toHaveCSS('margin-top', '16px');
      await expect(pane).toHaveJSProperty('tagName', 'ASIDE');
      for (const group of await groups.all()) {
        await expect(group).toHaveCSS('margin-top', '0px');
        await expect(group).toHaveCSS('border-top-width', '0px');
      }
      const groupBoxes = await groups.evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect();
          return { x: rect.x, y: rect.y, width: rect.width, bottom: rect.bottom };
        })
      );
      if (expectedColumns === 2) {
        expect(groupBoxes[0].width).toBeCloseTo(groupBoxes[1].width, 0);
        expect(groupBoxes[0].y).toBeCloseTo(groupBoxes[1].y, 0);
        expect(groupBoxes[1].x - groupBoxes[0].x - groupBoxes[0].width).toBeCloseTo(16, 0);
      } else {
        expect(groupBoxes[1].y - groupBoxes[0].bottom).toBeCloseTo(16, 0);
        const labelPositions = await panel
          .locator('.hero-stat-label-text')
          .evaluateAll((elements) =>
            elements.map((element) => element.getBoundingClientRect().left)
          );
        expect(new Set(labelPositions).size).toBe(1);
      }
      const rowsFit = await panel.locator('.hero-stat-row').evaluateAll((elements) =>
        elements.every((element) => {
          const label = element.querySelector('dt')!.getBoundingClientRect();
          const value = element.querySelector('dd')!.getBoundingClientRect();
          return (
            label.right <= value.left &&
            value.right <= element.getBoundingClientRect().right + 1 &&
            element.scrollWidth <= element.clientWidth + 1
          );
        })
      );
      expect(rowsFit).toBe(true);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        )
      ).toBeLessThanOrEqual(1);
      if (!prefix)
        await pane
          .locator('..')
          .screenshot({ path: testInfo.outputPath(`player-hero-${width}.png`) });
    }

    // Lock the container boundary independently of viewport and Hero composition.
    await page.setViewportSize({ width: 1024, height: 1000 });
    for (const width of [447, 448]) {
      await panel.evaluate((element, size) => {
        element.style.width = `${size}px`;
      }, width);
      await expect
        .poll(() =>
          grid.evaluate(
            (element) => getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length
          )
        )
        .toBe(width === 448 ? 2 : 1);
    }
    await panel.evaluate((element) => {
      element.style.width = '';
    });
    await page.setViewportSize({ width: 390, height: 1000 });
    const before = await panel
      .locator('.hero-stat-label-text')
      .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().left));
    await panel
      .locator('.hero-stat-icon img')
      .first()
      .evaluate((image) => image.dispatchEvent(new Event('error')));
    await expect(panel.locator('[data-player-stat="hp"] img')).toHaveCount(0);
    const after = await panel
      .locator('.hero-stat-label-text')
      .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().left));
    expect(after).toEqual(before);
    await expect(panel.locator('[data-image-fallback]')).toHaveCount(0);
    const row = panel.locator('[data-player-stat="unknown_stat"]');
    await row.evaluate((element) => {
      element.querySelector('.hero-stat-label-text')!.textContent =
        'Synthetic very long localized label ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      element.querySelector('dd strong')!.textContent = '123,456,789,012,345,678,901,234';
    });
    expect(
      await row.evaluate(
        (element) =>
          element.querySelector('dt')!.getBoundingClientRect().right <=
            element.querySelector('dd')!.getBoundingClientRect().left &&
          element.scrollWidth <= element.clientWidth + 1
      )
    ).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('Player Hero stats show a single full-width group or the empty state', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  let stats = heroStats.slice(0, 1);
  await page.route('**/api/player/**', (route) =>
    route.fulfill({
      json: heroProfile(new URL(route.request().url()).searchParams.get('uid')!, stats)
    })
  );
  for (const [index, fields] of [heroStats.slice(0, 1), heroStats.slice(6, 7), []].entries()) {
    stats = fields;
    await page.goto(`/characters/1304/?uid=10000000${index + 1}`);
    const panel = page.locator('[data-player-stats-panel]');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('slider')).toBeDisabled();
    const groups = panel.locator('dl[data-player-stat-column]');
    await expect(groups).toHaveCount(fields.length ? 1 : 0);
    if (fields.length) {
      const widths = await groups.evaluate((element) => ({
        list: element.getBoundingClientRect().width,
        grid: element.parentElement!.getBoundingClientRect().width
      }));
      expect(widths.list).toBeCloseTo(widths.grid, 0);
    } else await expect(panel.locator('.data-placeholder')).toBeVisible();
  }
});

test('Player Hero stats keep pane padding stable while loading and falling back', async ({
  page
}) => {
  let finishResponse = () => {};
  const responseReady = new Promise<void>((resolve) => {
    finishResponse = resolve;
  });
  await page.route('**/api/player/**', async (route) => {
    await responseReady;
    await route.fulfill({
      status: 503,
      json: { error: { code: 'UPSTREAM_UNAVAILABLE', retryable: true } }
    });
  });
  await page.goto('/characters/1304/?uid=100000503&from=player');
  const pane = page.locator('.hero-basic-data-pane');
  try {
    await expect(pane.locator(':scope > .data-placeholder')).toBeVisible();
    await expect(page.locator('.player-detail-return a')).toHaveAttribute(
      'href',
      '/player/?uid=100000503'
    );
    await expect(page.locator('.player-context-notice a')).toHaveCount(0);
    const padding = await pane.evaluate((element) => getComputedStyle(element).paddingLeft);
    finishResponse();
    await expect(pane.locator('.base-stats-panel')).toBeVisible();
    await expect(pane).toHaveCSS('padding-left', padding);
    await expect(pane.getByRole('slider')).toBeEnabled();
  } finally {
    finishResponse();
  }
});

test('player traces use the selected build while the training shard loads', async ({ page }) => {
  const profile = playerProfile('100000001');
  const original = profile.characters[0];
  const baseBuild = 'area:showcase:position:1:order:0';
  const enhancedBuild = 'area:showcase:position:2:order:1';
  profile.characters = [
    { ...original, characterId: '1004', buildId: baseBuild, skillTree: [] },
    {
      ...original,
      characterId: '1004',
      buildId: enhancedBuild,
      display: { ...original.display, position: 2, sourceOrder: 1 },
      progression: { ...original.progression, enhanced: true },
      skillTree: [{ id: '11004101', level: 1 }]
    }
  ];
  await page.route('**/api/player/**', (route) => route.fulfill({ json: profile }));
  const shard = '**/generated/training/characters/1004.json';
  const release = Promise.withResolvers<void>();
  let requests = 0;
  await page.route(shard, async (route) => {
    requests += 1;
    await release.promise;
    await route.continue();
  });

  const buildUrl = (id: string) =>
    `/characters/1004/?uid=100000001&build=${encodeURIComponent(id)}`;
  const navigate = (id: string) =>
    page.evaluate((href) => {
      const link = document.createElement('a');
      link.href = href;
      document.body.append(link);
      link.click();
      link.remove();
    }, buildUrl(id));

  try {
    await page.goto(buildUrl(baseBuild));
    await expect.poll(() => requests).toBe(1);
    await navigate(enhancedBuild);
    await expect(page).toHaveURL(new RegExp(encodeURIComponent(enhancedBuild)));
  } finally {
    release.resolve();
  }

  const tree = page.locator('#traces [data-skill-tree-mode="readonly"]');
  await expect(tree).toHaveAttribute('data-training-profile', /^[1-9]\d*$/);
  await expect(tree.locator('[data-point-id="11004101"]')).toHaveAttribute(
    'data-trace-state',
    'active'
  );
  await navigate(baseBuild);
  await expect(tree).toHaveAttribute('data-training-profile', '0');
  await expect(tree.locator('[data-trace-state="active"]')).toHaveCount(0);

  await page.unroute(shard);
  await page.route(shard, (route) => route.fulfill({ status: 404 }));
  await page.goto(buildUrl(baseBuild));
  await expect(page.locator('#traces [data-training-tree-error]')).toBeVisible();
  await expect(page.locator('#traces [data-trace-abilities]')).toBeVisible();
  await expect(tree).toHaveCount(0);
});

test('reuses the Player cache and renders real progression without changing static mode', async ({
  page,
  isMobile
}) => {
  let requestCount = 0;
  await page.route('**/api/player/**', async (route) => {
    requestCount += 1;
    const uid = new URL(route.request().url()).searchParams.get('uid') ?? '';
    const profile = playerProfile(uid);
    profile.characters[0].skillTree = profile.characters[0].skillTree.map((entry) =>
      entry.id === '1304002' ? { ...entry, level: 12 } : entry
    );
    await route.fulfill({ json: profile });
  });

  await page.goto('/player/?uid=100000001');
  await expect(page.getByRole('heading', { name: 'Synthetic Player' })).toBeVisible();
  await page.getByRole('link', { name: /砂金/ }).click();

  await expect(page).toHaveURL(
    /\/characters\/1304\/\?uid=100000001&build=area%3Ashowcase%3Aposition%3A1%3Aorder%3A0&from=player$/
  );
  const playerContext = page.locator('.player-context-notice');
  await expect(playerContext).toBeVisible();
  await expect(playerContext).not.toContainText('100000001');
  await expect(page.locator('.player-detail-return a')).toHaveAttribute(
    'href',
    '/player/?uid=100000001'
  );
  expect(requestCount).toBe(1);

  const level = page.locator('[data-player-stats-panel]').getByRole('slider');
  const levelValue = page.locator('.player-stats-panel .skill-level-control__value');
  const promotionTag = levelValue.locator('.skill-effect-tag');
  await expect(page.locator('#training')).toHaveCount(0);
  await expect(page.locator('.section-nav a[href="#training"]')).toHaveCount(0);
  await expect(page.locator('#traces [aria-pressed]')).toHaveCount(0);
  await expect(level).toBeDisabled();
  await expect(level).toHaveAttribute('data-value', '80');
  await expect(promotionTag).toHaveText(/\S/);
  await expect(levelValue.locator('output')).not.toHaveText('');
  expect(
    await levelValue.evaluate((value) => {
      const tag = value.querySelector('.skill-effect-tag')!;
      const output = value.querySelector('output')!;
      return Boolean(tag.compareDocumentPosition(output) & Node.DOCUMENT_POSITION_FOLLOWING);
    })
  ).toBe(true);

  const basicCard = page.locator('[data-skill-category="basic"]');
  await expect(basicCard.getByRole('slider')).toBeDisabled();
  await expect(basicCard.locator('output')).toHaveText('Lv.6');
  const skill = page.locator('[data-skill-category="skill"]');
  const skillSlider = skill.getByRole('slider');
  await expect(skillSlider).toBeDisabled();
  await expect(skillSlider).toHaveAttribute('aria-valuenow', '12');
  await expect(skill.locator('output')).toHaveText('Lv.12');
  const track = skill.locator('[data-slot="slider-track"]');
  await track.scrollIntoViewIfNeeded();
  const bounds = (await track.boundingBox())!;
  await page.mouse.click(bounds.x + 1, bounds.y + bounds.height / 2);
  await page.mouse.move(bounds.x + bounds.width * 0.8, bounds.y + bounds.height / 2);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 1, bounds.y + bounds.height / 2, { steps: 4 });
  await page.mouse.up();
  await skillSlider.focus();
  await page.keyboard.press('Home');
  await expect(skillSlider).toHaveAttribute('aria-valuenow', '12');
  const technique = page.locator('[data-skill-category="technique"]');
  await expect(technique.getByRole('slider')).toHaveCount(0);
  await expect(technique.locator('output')).toHaveCount(0);
  await expect(technique.locator('[data-skill-id] .levelled-description')).toBeVisible();

  const tree = page.locator('#traces [data-skill-tree-mode="readonly"]');
  await expect(tree.getByRole('button')).toHaveCount(0);
  const activeTrace = tree.locator('[data-point-id="1304101"]');
  await activeTrace.focus();
  const traceTooltip = page.getByRole('tooltip');
  await expect(traceTooltip).toContainText((await activeTrace.getAttribute('aria-label'))!);
  await page.keyboard.press('Escape');
  await expect(traceTooltip).toBeHidden();
  await expect(tree.locator('[data-point-id="1304101"]')).toHaveAttribute(
    'data-trace-state',
    'active'
  );
  await expect(tree.locator('[data-point-id="1304102"]')).toHaveAttribute(
    'data-trace-state',
    'inactive'
  );
  await expect(tree.locator('[data-point-id="1304103"]')).toHaveAttribute(
    'data-trace-state',
    'inactive'
  );
  await expect(tree.locator('[data-point-id="1304001"]')).not.toHaveAttribute('data-trace-state');
  await tree.locator('[data-point-id="1304102"]').click();
  await expect(tree.locator('[data-point-id="1304102"]')).toHaveAttribute(
    'data-trace-state',
    'inactive'
  );
  await expect(page.locator('#traces [data-trace-id][data-player-state]')).toHaveCount(0);
  await expect(page.locator('#eidolons [data-player-state="active"]')).toHaveCount(3);
  await expect(page.locator('#eidolons [data-player-state="inactive"]')).toHaveCount(3);
  await expect(page.locator('[data-player-stat="hp"]')).toContainText('9,677');
  await expect(page.locator('.player-stats-panel button')).toHaveCount(0);
  await expect(page.locator('[data-player-stat="effect_hit"]')).toContainText('20%');
  await expect(page.locator('[data-player-stat="elation_dmg"] dt')).not.toHaveText('');
  await expect(page.locator('[data-player-stat="elation_dmg"] img')).toHaveAttribute(
    'src',
    '/generated-assets/relic-properties/IconJoy.png'
  );
  await expect(page.locator('[data-player-stat="sp_rate"]')).toContainText('124.4%');
  await expect(page.locator('#equipment')).toBeVisible();
  await expect(page.locator('#equipment-recommendation')).toHaveCount(0);
  const lightConeCard = page.locator('[data-player-light-cone="23023"]');
  await expect(lightConeCard).toContainText('命运从未公平');
  await expect(lightConeCard.getByRole('link')).toHaveAttribute(
    'href',
    '/light-cones/23023/?level=70&rank=2'
  );
  await expect(lightConeCard.locator('[data-player-light-cone-level="70"]')).toBeVisible();
  await expect(lightConeCard.locator('[data-player-light-cone-promotion="6"]')).toBeVisible();
  await expect(lightConeCard.locator('[data-player-light-cone-rank="2"]')).toBeVisible();
  await expect(lightConeCard.locator('[data-base-stat]')).toHaveCount(3);
  await expect(lightConeCard.locator('.levelled-description')).not.toBeEmpty();
  await expect(lightConeCard.locator('[data-player-light-cone-warning]')).toHaveCount(0);
  await expect(lightConeCard.locator('a, button, [role="slider"]')).toHaveCount(1);
  const lightConeImage = lightConeCard.locator('[data-player-light-cone-artwork] img');
  await expect(lightConeImage).toHaveAttribute('src', /light-cones\/portrait\/23023\.webp$/);
  await lightConeImage.scrollIntoViewIfNeeded();
  await lightConeImage.evaluate((image: HTMLImageElement) => image.decode());
  await expect(lightConeImage).toHaveCSS('object-fit', 'contain');
  const coneIdentity = lightConeCard.locator('[data-player-light-cone-identity]');
  const coneStats = lightConeCard.locator('[data-player-light-cone-stats]');
  const coneEffect = lightConeCard.locator('[data-player-light-cone-effect]');
  await expect(page.locator('[data-player-relic-slot]')).toHaveCount(6);
  const { relicSlots } = readGameLabels('zh-CN');
  for (const slot of ['HEAD', 'HAND', 'BODY', 'FOOT', 'NECK', 'OBJECT'] as const)
    await expect(page.locator(`[data-player-relic-slot="${slot}"]`)).toContainText(
      relicSlots[slot]
    );
  await expect(page.locator('[data-player-relic-slot="BODY"]')).toHaveAttribute(
    'href',
    '/relics/103/'
  );
  await expect(page.locator('[data-player-relic-slot="NECK"]')).toHaveAttribute(
    'href',
    '/relics/310/'
  );
  await expect(
    page.locator('[data-player-relic-slot="BODY"] [data-recommended="true"]')
  ).toHaveCount(2);
  const bodySubAffixes = page.locator(
    '[data-player-relic-slot="BODY"] [data-affix-presentation="sub"]'
  );
  await expect(bodySubAffixes).toHaveCount(2);
  await expect(bodySubAffixes.locator('strong')).toHaveText(['8.2%', '76']);
  await expect(
    page.locator('[data-player-relic-slot="BODY"] [data-affix-presentation="main"] strong')
  ).toHaveText('54.0%');
  const relicIconContainment = await page.locator('[data-player-relic-slot]').evaluateAll((cards) =>
    cards.map((card) => {
      const header = card.querySelector('[data-slot="card-header"]')!.getBoundingClientRect();
      const icon = card.querySelector<HTMLElement>('[data-relic-icon-presentation="header"]')!;
      const bounds = icon.getBoundingClientRect();
      return (
        bounds.left >= header.left - 1 &&
        bounds.top >= header.top - 1 &&
        bounds.right <= header.right + 1 &&
        bounds.bottom <= header.bottom + 1
      );
    })
  );
  expect(relicIconContainment.every(Boolean)).toBe(true);
  const relicCardGeometry = await page.locator('[data-player-relic-slot]').evaluateAll((cards) =>
    cards.map((card) => {
      const cardBounds = card.getBoundingClientRect();
      const trackedContent = [
        card.querySelector('[data-relic-icon-presentation="header"]'),
        card.querySelector('[data-player-relic-level]'),
        card.querySelector('[data-affix-presentation="main"]'),
        ...card.querySelectorAll('[data-affix-presentation="sub"]')
      ].filter((element): element is Element => element !== null);
      return {
        contentContained: trackedContent.every((element) => {
          const bounds = element.getBoundingClientRect();
          return (
            bounds.left >= cardBounds.left - 1 &&
            bounds.top >= cardBounds.top - 1 &&
            bounds.right <= cardBounds.right + 1 &&
            bounds.bottom <= cardBounds.bottom + 1
          );
        })
      };
    })
  );
  expect(relicCardGeometry).toHaveLength(6);
  expect(relicCardGeometry.every(({ contentContained }) => contentContained)).toBe(true);

  const contextBounds = await page
    .locator('.detail-profile-hero__character-content')
    .evaluate((content) => {
      const context = content.querySelector<HTMLElement>('.player-context-notice')!;
      const identity = content.querySelector<HTMLElement>('.hero-identity-copy')!;
      return {
        contextTop: context.getBoundingClientRect().top,
        identityBottom: identity.getBoundingClientRect().bottom,
        contextBottom: context.getBoundingClientRect().bottom,
        identityTop: identity.getBoundingClientRect().top
      };
    });
  expect(contextBounds.contextTop).toBeGreaterThanOrEqual(contextBounds.identityTop - 1);
  expect(contextBounds.contextBottom).toBeLessThanOrEqual(contextBounds.identityBottom + 1);

  if (isMobile) {
    const identityBounds = (await coneIdentity.boundingBox())!;
    const statBounds = (await coneStats.boundingBox())!;
    const effectBounds = (await coneEffect.boundingBox())!;
    expect(statBounds.y).toBeGreaterThanOrEqual(identityBounds.y + identityBounds.height);
    expect(effectBounds.y).toBeGreaterThanOrEqual(statBounds.y + statBounds.height);
    const columns = await page
      .locator('.player-stats-grid')
      .evaluate((element) =>
        getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).filter(Boolean)
      );
    expect(columns).toHaveLength(1);
    const relicColumns = await page
      .locator('[data-player-relic-grid]')
      .evaluate((element) =>
        getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).filter(Boolean)
      );
    expect(relicColumns).toHaveLength(1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
    ).toBeLessThanOrEqual(1);
  } else {
    await page.setViewportSize({ width: 1280, height: 900 });
    const identityBounds = (await coneIdentity.boundingBox())!;
    const statBounds = (await coneStats.boundingBox())!;
    expect(statBounds.x).toBeGreaterThanOrEqual(identityBounds.x + identityBounds.width);
    expect(statBounds.y).toBeLessThan(identityBounds.y + identityBounds.height);
    await expect(page.locator('.detail-profile-hero--character')).toHaveCSS(
      'grid-template-columns',
      /\S+\s+\S+/
    );
    await page.setViewportSize({ width: 1180, height: 900 });
    const stackedColumns = await page
      .locator('.detail-profile-hero--character')
      .evaluate((element) => getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/));
    expect(stackedColumns).toHaveLength(1);

    await page.setViewportSize({ width: 900, height: 900 });
    const mediumRelicColumns = await page
      .locator('[data-player-relic-grid]')
      .evaluate((element) =>
        getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).filter(Boolean)
      );
    expect(mediumRelicColumns).toHaveLength(2);
  }

  const lightConeLink = lightConeCard.getByRole('link');
  await lightConeLink.focus();
  await expect(lightConeLink).toBeFocused();
  await lightConeLink.press('Enter');
  await expect(page).toHaveURL(/\/light-cones\/23023\/\?level=70&rank=2$/);
  await expect(page.locator('.global-breadcrumb a').last()).toHaveAttribute(
    'href',
    '/light-cones/'
  );
  const lightConeLevel = page.locator('#light-cone-level-23023');
  await expect(lightConeLevel).toBeEnabled();
  await expect(lightConeLevel).toHaveAttribute('data-value', '70');
  const rank = page.locator('#superimposition-level-23023');
  await expect(rank).toBeEnabled();
  await expect(rank).toHaveAttribute('aria-valuenow', '2');
  await setSliderValue(lightConeLevel, '42');
  await setSliderValue(rank, '3');
  await expect(lightConeLevel).toHaveAttribute('data-value', '42');
  await expect(rank).toHaveAttribute('aria-valuenow', '4');

  await page.goto('/en/characters/1304/?uid=100000001');
  await expect(page.locator('.player-stats-panel .skill-effect-tag')).toHaveText(/\S/);
  await expect(page.locator('[data-player-stat="elation_dmg"] dt')).not.toHaveText('');
  await expect(page.locator('[data-player-stat="elation_dmg"]')).not.toContainText('elation_dmg');
  await expect(page.locator('[data-player-light-cone="23023"] a')).toHaveAttribute(
    'href',
    '/en/light-cones/23023/?level=70&rank=2'
  );
  await expect(page.locator('[data-player-relic-slot="BODY"]')).toHaveAttribute(
    'href',
    '/en/relics/103/'
  );

  await page.goto('/characters/1304/');
  const staticLevel = page.locator('#character-level-1304');
  await expect(staticLevel).toBeEnabled();
  await expect(page.locator('.base-stats-panel .skill-effect-tag')).toHaveCount(1);
  await expect(page.locator('[data-player-stats-panel]')).toHaveCount(0);
  await expect(page.locator('#eidolons [data-player-state]')).toHaveCount(0);
  await expect(page.locator('#build-guide')).toBeVisible();
  await expect(page.locator('#equipment')).toHaveCount(0);
});

test('keeps Light Cone shard loading independent and renders the Path warning at narrow widths', async ({
  page
}, testInfo) => {
  const uid = '100000001';
  const profile = playerProfile(uid);
  const second = {
    ...profile.characters[0],
    buildId: 'area:showcase:position:2:order:1',
    display: { area: 'showcase', position: 2, sourceOrder: 1 },
    lightCone: { lightConeId: '20000', level: 70, promotion: 5, rank: 2 }
  };
  profile.characters.push(second);
  await page.route('**/api/player/**', (route) => route.fulfill({ json: profile }));

  let releaseFirst: () => void = () => {};
  const firstDeferred = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  const firstShard = '**/generated/en/player-light-cones/23023.json';
  await page.route(
    firstShard,
    async (route) => {
      await firstDeferred;
      await route.continue();
    },
    { times: 1 }
  );
  await page.route(
    '**/generated/en/player-light-cones/20000.json',
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 }
  );

  await page.goto(`/en/player/?uid=${uid}`);
  const playerLink = (buildId: string) =>
    page.locator(`.player-characters a[href*="build=${encodeURIComponent(buildId)}"]`);
  await playerLink(profile.characters[0].buildId).click();
  const effect = page.locator('[data-player-light-cone-effect]');
  await expect(effect).toHaveAttribute('data-details-state', 'loading');
  await expect(page.locator('[data-player-relic-slot]')).toHaveCount(6);
  await page.locator('.player-detail-return a').click();
  await playerLink(second.buildId).click();
  const cone = page.locator('[data-player-light-cone="20000"]');
  await expect(cone.locator('[data-details-state="unavailable"]')).toBeVisible();
  await expect(cone.getByRole('link')).toHaveAttribute(
    'href',
    '/en/light-cones/20000/?level=70&rank=2'
  );
  const firstResponse = page.waitForResponse((response) =>
    response.url().endsWith('/player-light-cones/23023.json')
  );
  releaseFirst();
  expect((await firstResponse).ok()).toBe(true);
  await expect(cone.locator('[data-details-state="unavailable"]')).toBeVisible();
  await expect(cone.locator('[data-base-stat]')).toHaveCount(0);

  await page.locator('.player-detail-return a').click();
  await playerLink(second.buildId).click();
  const warning = cone.locator('[data-player-light-cone-warning]');
  await expect(warning).toBeVisible();
  const conePath = await cone.locator('[data-icon-kind="path"]').getAttribute('aria-label');
  expect(conePath).toBeTruthy();
  await expect(warning.locator('[data-game-color]')).toHaveText(conePath!);
  await expect(cone.locator('.levelled-description')).not.toBeEmpty();
  for (const width of testInfo.project.name === 'mobile-chromium' ? [320] : [1440, 768]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await cone.evaluate((card) => card.scrollWidth - card.clientWidth)).toBeLessThanOrEqual(
      1
    );
    await cone.locator('[data-player-light-cone-artwork] img').scrollIntoViewIfNeeded();
    await cone
      .locator('[data-player-light-cone-artwork] img')
      .evaluate((image: HTMLImageElement) => image.decode());
    await cone.screenshot({ path: testInfo.outputPath(`light-cone-${width}.png`) });
  }
});

for (const prefix of ['', '/en'])
  test(`renders concise relic scores in ${prefix ? 'en' : 'zh-CN'}`, async ({
    page,
    isMobile
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (/hydration|invalid.*nesting/i.test(message.text())) errors.push(message.text());
    });
    let requests = 0;
    await page.route('**/api/player/**', async (route) => {
      requests++;
      const fixture = playerProfile(new URL(route.request().url()).searchParams.get('uid') ?? '');
      Object.assign(fixture.characters[0], {
        relicScore: {
          version: 3,
          algorithmVersion: 3,
          build: {
            status: 'available',
            algorithmVersion: 3,
            score: 84.3,
            statCompletion: 0.835,
            mainContribution: 0.28,
            subContribution: 0.555,
            setIntegrity: 1,
            effectiveHits: { status: 'exact', known: 24, total: 24, unknownRecommendedSubstats: 0 }
          },
          pieces: Object.fromEntries(
            ['HEAD', 'HAND', 'BODY', 'FOOT', 'NECK', 'OBJECT'].map((slot, index) => [
              slot,
              {
                status: 'available',
                algorithmVersion: 3,
                score: 80,
                mainMode: index < 2 ? 'fixed' : 'continuous',
                mainSuitability: index < 2 ? null : 1,
                mainCompletion: index < 2 ? null : 1,
                mainContribution: index < 2 ? 0 : 0.35,
                subContribution: index < 2 ? 0.8 : 0.45,
                substatPercentile: 0.8,
                rawSubUtility: 4,
                effectiveHits: {
                  status: 'exact',
                  known: 4,
                  total: 4,
                  unknownRecommendedSubstats: 0
                },
                substats: [
                  { key: 'DefenceAddedRatio', weight: 1, rollEq: 2, utility: 2, effectiveHit: 2 }
                ]
              }
            ])
          )
        }
      });
      await route.fulfill({ json: fixture });
    });
    await page.goto(
      `${prefix}/characters/1304/?uid=100000001&build=area%3Ashowcase%3Aposition%3A1%3Aorder%3A0`
    );
    const summary = page.locator('[data-player-relic-score-summary]');
    await expect(summary.locator('[data-player-build-score]')).toHaveText('84.3');
    await expect(summary.locator('[data-player-effective-hits] strong')).toHaveText('24');
    const breakdown = summary.locator('[data-player-score-breakdown]');
    await expect(breakdown.locator('dt')).toHaveCount(2);
    await expect(breakdown.locator('dd')).toHaveText(['84%', '100%']);
    await expect(summary).not.toContainText('V2');
    await expect(page.locator('[data-player-relic-piece-score] strong')).toHaveText(
      Array(6).fill('80.0')
    );
    await expect(
      page.locator(
        '[data-player-rating-v2-details], [data-player-rating-v2-main], [data-player-rating-v2-sub], [data-player-main-suitability], [data-player-rating-v2-substat]'
      )
    ).toHaveCount(0);
    await expect(
      page.locator('[data-player-relic-slot="HEAD"] [data-player-affix-count] [aria-hidden]')
    ).toHaveText('×2');
    const assertSummaryContained = async () => {
      expect(
        await summary.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          return [...element.querySelectorAll('dt, dd')].every((metric) => {
            const box = metric.getBoundingClientRect();
            return box.left >= bounds.left && box.right <= bounds.right;
          });
        })
      ).toBe(true);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        )
      ).toBeLessThanOrEqual(1);
    };
    await assertSummaryContained();
    for (const width of isMobile ? [390, 320] : [1440, 1081, 1080, 900, 681, 680, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await assertSummaryContained();
      const grid = page.locator('[data-player-relic-grid]');
      const columns = await grid.evaluate((element) =>
        getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/)
      );
      expect(columns).toHaveLength(width >= 1080 ? 3 : width >= 680 ? 2 : 1);
      for (const card of await grid.locator('[data-player-relic-slot]').all()) {
        const geometry = await card.evaluate((element) => {
          const header = element.querySelector('[data-slot="card-header"]')!;
          const level = header.querySelector('[data-player-relic-level]')!.getBoundingClientRect();
          const badge = header
            .querySelector('[data-player-relic-piece-score]')!
            .getBoundingClientRect();
          const title = header.querySelector('[data-slot="card-title"]')!.getBoundingClientRect();
          return {
            gap: badge.top - level.bottom,
            rightDifference: Math.abs(badge.right - level.right),
            separated: title.right <= badge.left,
            overflow: element.scrollWidth - element.clientWidth
          };
        });
        expect(geometry.gap).toBeGreaterThanOrEqual(0);
        expect(geometry.gap).toBeLessThanOrEqual(5);
        expect(geometry.rightDifference).toBeLessThanOrEqual(1);
        expect(geometry.separated).toBe(true);
        expect(geometry.overflow).toBeLessThanOrEqual(1);
      }
    }
    await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 900 });
    if (!prefix)
      await page
        .locator('#equipment')
        .screenshot({ path: testInfo.outputPath('relic-equipment.png') });
    if (!isMobile) {
      await page.setViewportSize({ width: 768, height: 1024 });
      await assertSummaryContained();
      if (!prefix)
        await page
          .locator('#equipment')
          .screenshot({ path: testInfo.outputPath('relic-equipment-tablet.png') });
    }
    await expect.poll(() => requests).toBe(1);
    const relicLink = page.locator('a[data-player-relic-slot="HEAD"]');
    await expect(relicLink.locator('a, button, input, select, textarea, [tabindex]')).toHaveCount(
      0
    );
    await relicLink.focus();
    await expect(relicLink).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(`${prefix}/relics/103/`);
    await page.goBack();
    await expect(relicLink).toBeVisible();
    await relicLink.click();
    await expect(page).toHaveURL(`${prefix}/relics/103/`);
    expect(errors).toEqual([]);
  });

test('keeps piece scores when a five-piece build cannot be scored', async ({ page }) => {
  await page.route('**/api/player/**', async (route) => {
    const uid = new URL(route.request().url()).searchParams.get('uid') ?? '';
    const fixture = playerProfile(uid);
    fixture.characters[0].relics.pop();
    Object.assign(fixture.characters[0], {
      relicScore: {
        version: 3,
        algorithmVersion: 3,
        build: { status: 'unavailable', reason: 'incomplete-build' },
        pieces: Object.fromEntries(
          ['HEAD', 'HAND', 'BODY', 'FOOT', 'NECK'].map((slot) => [
            slot,
            {
              status: 'available',
              score: 84.5,
              mainCompletion: 1,
              algorithmVersion: 3,
              mainMode: 'continuous',
              mainSuitability: 1,
              mainContribution: 0.35,
              subContribution: 0.495,
              substats: [],
              substatPercentile: 0.7,
              rawSubUtility: 10,
              effectiveHits: {
                status: 'exact',
                known: 4,
                unknownRecommendedSubstats: 0,
                total: 4
              }
            }
          ])
        )
      }
    });
    await route.fulfill({ json: fixture });
  });

  await page.goto(
    '/characters/1304/?uid=100000001&build=area%3Ashowcase%3Aposition%3A1%3Aorder%3A0'
  );
  const summary = page.locator('[data-player-relic-score-summary]');
  await expect(summary.locator('[data-player-build-score]')).toHaveText('—');
  await expect(summary.locator('[data-player-build-score-unavailable]')).toBeVisible();
  await expect(page.locator('[data-player-relic-piece-score]')).toHaveCount(5);
  await expect(
    page.locator('[data-player-relic-slot="HEAD"] [data-player-relic-piece-score] strong')
  ).toHaveText('84.5');
  await expect(page.locator('[data-player-relic-slot="OBJECT"]')).toHaveAttribute(
    'data-player-relic-state',
    'empty'
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
  ).toBeLessThanOrEqual(1);
});

test('keeps static detail available for invalid, missing and failed Player context', async ({
  page
}) => {
  let requestCount = 0;
  await page.route('**/api/player/**', async (route) => {
    requestCount += 1;
    const uid = new URL(route.request().url()).searchParams.get('uid') ?? '';
    if (uid === '100000503') {
      await route.fulfill({
        status: 503,
        json: { error: { code: 'UPSTREAM_UNAVAILABLE', retryable: true } }
      });
      return;
    }
    await route.fulfill({ json: playerProfile(uid, false) });
  });

  await page.goto('/characters/1304/?uid=abc&from=player');
  await expect(page.locator('.player-context-notice--fallback')).toBeVisible();
  await expect(page.locator('.global-breadcrumb a').last()).toHaveAttribute('href', '/characters/');
  await expect(page.locator('#character-level-1304')).toBeEnabled();
  await expect(page.locator('#equipment-recommendation')).toBeVisible();
  expect(requestCount).toBe(0);

  await page.goto('/characters/1304/?uid=100000002&from=player');
  await expect(page.locator('.player-context-notice--fallback')).toBeVisible();
  await expect(page.locator('.player-detail-return a')).toHaveAttribute(
    'href',
    '/player/?uid=100000002'
  );
  await expect(page.locator('.player-context-notice a')).toHaveCount(0);
  await expect(page.locator('#character-level-1304')).toBeEnabled();
  await expect(page.locator('#equipment-recommendation')).toBeVisible();

  await page.goto('/characters/1304/?uid=100000503&from=player');
  await expect(page.locator('.player-context-notice--fallback')).toBeVisible();
  await expect(page.locator('.player-detail-return a')).toHaveAttribute(
    'href',
    '/player/?uid=100000503'
  );
  await expect(page.locator('.player-context-notice a')).toHaveCount(0);
  await expect(page.locator('#character-level-1304')).toBeEnabled();
  await expect(page.locator('#equipment-recommendation')).toBeVisible();
  expect(requestCount).toBe(2);
});
