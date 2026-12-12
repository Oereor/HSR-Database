import { readFileSync } from 'node:fs';
import { switchLanguage } from '../helpers/language';
import { gameTextToPlain } from '../../src/lib/domain/game-text';
import { detail_light_cone_signature } from '../../src/lib/paraglide/messages.js';
import { setSliderValue } from '../helpers/slider';
import { expect, test } from '@playwright/test';

test('光锥 Detail Hero 使用完整 contain portrait、单一 Hero 命途标签与稳定降级', async ({
  page
}) => {
  for (const id of ['20000', '21015', '21034', '23029', '23039']) {
    await page.goto(`/light-cones/${id}/`);
    const hero = page.locator('.detail-profile-hero--light-cone');
    const stage = hero.locator(`[data-light-cone-portrait="${id}"]`);
    const image = stage.locator('img');
    await expect(hero).toHaveCount(1);
    await expect(image).toHaveAttribute('src', `/generated-assets/light-cones/portrait/${id}.webp`);
    await expect(image).toHaveCSS('object-fit', 'contain');
    await expect(hero.locator('.hero-identity-metadata [data-icon-kind="path"]')).toHaveAttribute(
      'data-label-size',
      'hero'
    );
    await expect(hero.locator('.hero-identity-metadata [data-icon-kind="element"]')).toHaveCount(0);
    await expect(hero.locator('.hero-description')).toHaveCount(0);
    await expect(hero.locator('.hero-identity-copy')).not.toContainText(/仅对|装备者|叠影/);
  }

  await page.goto('/light-cones/20000/');
  const stage = page.locator('[data-light-cone-portrait="20000"]');
  const before = await stage.boundingBox();
  await stage.locator('img').evaluate((image) => image.dispatchEvent(new Event('error')));
  await expect(stage).toHaveAttribute('data-artwork-available', 'false');
  await expect(stage.locator('img')).toHaveCount(0);
  const after = await stage.boundingBox();
  expect(after!.height).toBeCloseTo(before!.height, 0);
});

test('光锥等级与叠影滑块独立、控件先于效果且动态参数更新', async ({ page }) => {
  await page.goto('/light-cones/20000/');
  const inspection = page.locator('.detail-profile-hero__inspection');
  const stats = page.locator('.base-stats-panel');
  const superimposition = page.locator('.superimposition-panel');
  await expect(stats.locator('output')).toHaveText('Lv.80');
  await expect(stats.locator('dl.inspection-stat-list')).toHaveCount(1);
  await expect(stats.locator('.inspection-stat-row')).toHaveCount(3);
  await expect(stats.locator('.inspection-stat-row > dt')).toHaveCount(3);
  for (const field of ['hp', 'attack', 'defence']) {
    await expect(stats.locator(`[data-base-stat="${field}"] > dt`)).not.toHaveText('');
  }
  await expect(stats.locator('.inspection-stat-row > dd')).toHaveCount(3);
  await expect(stats.locator('[data-base-stat="hp"] > dd')).toHaveText('847');
  await expect(stats).not.toContainText(/HP|ATK|DEF|SPD/);
  await expect(inspection.locator('.info-card')).toHaveCount(0);
  await expect(page.locator('.detail-section .base-stats-panel')).toHaveCount(0);
  await expect(page.locator('.detail-section .superimposition-panel')).toHaveCount(0);
  await expect(superimposition.getByRole('heading', { level: 3 })).toHaveText('危机');
  await expect(superimposition.locator('output')).toHaveText('Lv.1');
  await expect(superimposition.locator('.scaling-value')).toHaveText('12%');
  expect(
    await inspection.evaluate((panel) =>
      [
        ...panel.querySelectorAll(
          '.stat-level-control, [data-base-stat], :scope > [data-slot="separator"], .superimposition-panel > .skill-level-control, .superimposition-effect > h3, .superimposition-effect > .levelled-description'
        )
      ].map((element) => {
        if (element.classList.contains('stat-level-control')) return 'level';
        if (element.hasAttribute('data-base-stat')) return element.getAttribute('data-base-stat');
        if (element.getAttribute('data-slot') === 'separator') return 'divider';
        if (element.matches('.superimposition-panel > .skill-level-control'))
          return 'superimposition';
        if (element.matches('h3')) return 'passive';
        return 'effect';
      })
    )
  ).toEqual([
    'level',
    'hp',
    'attack',
    'defence',
    'divider',
    'superimposition',
    'passive',
    'effect'
  ]);
  expect(
    await inspection
      .locator(':scope > *')
      .evaluateAll((children) =>
        children.map((child) =>
          child.getAttribute('data-slot') === 'separator'
            ? 'separator'
            : child.classList.contains('base-stats-panel')
              ? 'base-stats-panel'
              : child.className
        )
      )
  ).toEqual(['base-stats-panel', 'separator', 'superimposition-panel']);
  expect(
    await superimposition.evaluate((panel) => {
      const slider = panel.querySelector('[role="slider"]')!;
      const heading = panel.querySelector('h3')!;
      return Boolean(slider.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING);
    })
  ).toBe(true);
  await setSliderValue(stats.locator('[role="slider"]'), '1');
  await setSliderValue(superimposition.locator('[role="slider"]'), '4');
  await expect(superimposition.locator('.scaling-value')).toHaveText('24%');
});

for (const prefix of ['', '/en']) {
  test(`光锥详情只用 query 初始化等级与叠影并安全处理非法值 (${prefix || 'zh-CN'})`, async ({
    page
  }) => {
    await page.goto(`${prefix}/light-cones/20000/?level=37&rank=3`);
    const level = page.locator('#light-cone-level-20000');
    const rank = page.locator('#superimposition-level-20000');
    const tag = page.locator('.base-stats-panel .skill-level-control__value .skill-effect-tag');

    await expect(level).toHaveAttribute('data-value', '37');
    await expect(rank).toHaveAttribute('aria-valuenow', '3');
    await expect(tag).toBeVisible();
    const tagAt37 = await tag.innerText();
    await setSliderValue(level, '42');
    await expect(tag).not.toHaveText(tagAt37);
    const tagAt42 = await tag.innerText();
    await setSliderValue(rank, '4');
    await expect(level).toHaveAttribute('data-value', '42');
    await expect(rank).toHaveAttribute('aria-valuenow', '5');
    await expect(tag).toHaveText(tagAt42);

    await page.goto(`${prefix}/light-cones/20000/?level=invalid&rank=invalid`);
    await expect(page.locator('#light-cone-level-20000')).toHaveAttribute('data-value', '80');
    await expect(page.locator('#superimposition-level-20000')).toHaveAttribute(
      'aria-valuenow',
      '1'
    );
    await expect(tag).toBeVisible();
    const tagAt80 = await tag.innerText();

    await page.goto(`${prefix}/light-cones/20000/?level=0&rank=99`);
    await expect(page.locator('#light-cone-level-20000')).toHaveAttribute('data-value', '1');
    await expect(page.locator('#superimposition-level-20000')).toHaveAttribute(
      'aria-valuenow',
      '5'
    );
    await expect(tag).not.toHaveText(tagAt80);
  });
}

for (const [cone, avatar] of [
  ['23049', '1413'],
  ['23048', '1412'],
  ['23000', '1003'],
  ['23045', '1014'],
  ['23051', '1414'],
  ['23057', '1506'],
  ['24000', ''],
  ['20000', '']
]) {
  test(`signature character navigation and layout ${cone}`, async ({ page }) => {
    const route = `/light-cones/${cone}/`;
    const hero = page.locator('.detail-profile-hero--light-cone');
    const link = hero.locator('[data-signature-character]');
    await page.goto(route);
    for (const locale of ['zh-CN', 'en'] as const) {
      const prefix = locale === 'en' ? '/en' : '';
      if (prefix) await switchLanguage(page, locale, prefix + route);
      await expect(hero).toBeVisible();
      if (!avatar) {
        await expect(link).toHaveCount(0);
        continue;
      }
      const character = JSON.parse(
        readFileSync(`src/lib/generated/views/${locale}/details/characters/${avatar}.json`, 'utf8')
      );
      await expect(link).toHaveAccessibleName(
        detail_light_cone_signature({ character: gameTextToPlain(character.name) }, { locale })
      );
      await expect(link).toHaveAttribute('href', `${prefix}/characters/${avatar}/`);
      const icon = link.locator('img');
      await expect(icon).toHaveAttribute('src', `/generated-assets/characters/icons/${avatar}.png`);
      await expect
        .poll(() => icon.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
      const path = hero.locator('[data-icon-kind="path"]');
      const pill = link.locator('[data-icon-kind="character"]');
      for (const property of ['border-radius', 'background-color', 'padding', 'gap', 'font-size'])
        await expect(pill).toHaveCSS(
          property,
          await path.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property)
        );
      expect(await hero.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      if (cone === '23049') {
        expect((await pill.boundingBox())!.height).toBeCloseTo(
          (await path.boundingBox())!.height,
          0
        );
        await expect(page.locator('.site-shell')).toHaveAttribute('data-app-ready', 'true');
        await icon.evaluate((el) => el.dispatchEvent(new Event('error')));
        await expect(pill).toHaveAttribute('data-icon-missing', 'true');
      }
    }
    if (avatar) {
      await link.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(`/en/characters/${avatar}/`);
    }
  });
}
