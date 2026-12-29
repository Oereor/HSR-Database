import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { ElementType } from '../../src/lib/domain/elements';
import type { EndgameDatasetByMode } from '../../src/lib/domain/endgame';
import type { GameLabels } from '../../src/lib/domain/game-labels';
import { gameTextToPlain } from '../../src/lib/domain/game-text';
import { readGameLabels } from '../helpers/game-labels';

const challengeSamples = [
  {
    route: 'moc/1037/?encounter=5612',
    switchTo: '5611',
    nextFirstSlot: ['Physical', 'Wind'],
    slots: [
      ['Physical', 'Fire'],
      ['Ice', 'Lightning'],
      ['Fire', 'Imaginary']
    ]
  },
  {
    route: 'pf/2028/?encounter=20284',
    switchTo: '20283',
    nextFirstSlot: ['Ice', 'Lightning'],
    slots: [
      ['Physical', 'Lightning'],
      ['Fire', 'Quantum'],
      ['Physical', 'Imaginary']
    ]
  },
  {
    route: 'as/3023/?encounter=30234',
    switchTo: '30233',
    nextFirstSlot: ['Fire', 'Ice', 'Lightning', 'Quantum'],
    slots: [
      ['Fire', 'Ice', 'Lightning', 'Quantum'],
      ['Physical', 'Fire', 'Ice', 'Quantum'],
      ['Physical', 'Fire', 'Quantum', 'Imaginary']
    ]
  }
] as const satisfies readonly {
  route: string;
  switchTo: string;
  nextFirstSlot: readonly ElementType[];
  slots: readonly (readonly ElementType[])[];
}[];

const arbitrationSamples = [
  ['1201:preliminary', ['Lightning', 'Quantum']],
  ['1202:preliminary', ['Ice']],
  ['1203:preliminary', ['Physical', 'Imaginary']],
  ['1204:normal', ['Physical', 'Quantum', 'Imaginary']],
  ['1204:hard', ['Physical', 'Quantum', 'Imaginary']]
] as const satisfies readonly (readonly [string, readonly ElementType[]])[];

async function expectRecommendations(
  node: Locator,
  elements: readonly ElementType[],
  labels: GameLabels
) {
  const row = node.locator('[data-endgame-recommended-elements]');
  await expect(row.getByText(labels.terms.recommendedTypes, { exact: true })).toBeVisible();
  const capsules = row.locator('[data-icon-kind="element"]');
  await expect(capsules).toHaveText(elements.map((element) => labels.elements[element]));
  await expect(capsules.locator('img')).toHaveCount(elements.length);
  await expect(capsules.first()).toHaveCSS('border-radius', '999px');
  await expect(capsules.first().locator('[data-monochrome-icon]')).toHaveCSS(
    'mask-image',
    /elements\//
  );
  await expect(row.locator('a, button, [tabindex]')).toHaveCount(0);
  return row;
}

async function changeEncounter(page: Page, encounter: string) {
  const trigger = page.locator('.endgame-local-nav-trigger');
  if (await trigger.isVisible()) {
    await trigger.press('Enter');
    const option = page.getByRole('option').and(page.locator(`[data-value="${encounter}"]`));
    await option.click();
  } else {
    await page
      .locator(`.endgame-local-nav a[href="?encounter=${encodeURIComponent(encounter)}"]`)
      .press('Enter');
  }
  await expect(page).toHaveURL((url) => url.searchParams.get('encounter') === encounter);
}

for (const locale of ['zh-CN', 'en'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`endgame recommendations render and follow encounters (${locale}, ${theme})`, async ({
      page,
      isMobile
    }) => {
      test.setTimeout(90_000);
      const labels = readGameLabels(locale);
      const prefix = locale === 'en' ? '/en' : '';
      await page.addInitScript((theme) => localStorage.setItem('hsr-database-theme', theme), theme);

      for (const { route, switchTo, nextFirstSlot, slots } of challengeSamples) {
        await page.goto(`${prefix}/endgame/${route}`);
        await expect(page.locator('html')).toHaveClass(theme);
        const nodes = page.locator('[data-battle-slot]');
        await expect(nodes).toHaveCount(slots.length);
        for (const [index, elements] of slots.entries()) {
          const node = nodes.nth(index);
          await expect(node).toHaveAttribute('data-battle-slot', String(index + 1));
          const row = await expectRecommendations(node, elements, labels);
          if (route.startsWith('moc/') && index === 0) {
            const heading = node.getByRole('heading', { level: 3 }).first();
            const [titleBox, rowBox] = await Promise.all([
              heading.boundingBox(),
              row.boundingBox()
            ]);
            if (isMobile && rowBox!.y >= titleBox!.y + titleBox!.height) {
              expect(Math.abs(rowBox!.x - titleBox!.x)).toBeLessThanOrEqual(1);
            } else {
              const gap = rowBox!.x - (titleBox!.x + titleBox!.width);
              expect(gap).toBeGreaterThan(0);
              expect(gap).toBeLessThanOrEqual(20);
              const titleCenter = titleBox!.y + titleBox!.height / 2;
              const rowCenter = rowBox!.y + rowBox!.height / 2;
              expect(Math.abs(titleCenter - rowCenter)).toBeLessThanOrEqual(1);
            }
            const headingRow = heading.locator('..');
            await headingRow.evaluate((element) => (element.style.width = '170px'));
            const [narrowTitle, narrowRow] = await Promise.all([
              heading.boundingBox(),
              row.boundingBox()
            ]);
            expect(narrowRow!.y).toBeGreaterThanOrEqual(narrowTitle!.y + narrowTitle!.height);
            expect(Math.abs(narrowRow!.x - narrowTitle!.x)).toBeLessThanOrEqual(1);
            await headingRow.evaluate((element) => element.style.removeProperty('width'));
          }
        }
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        ).toBeLessThanOrEqual(1);
        await expect(page.locator('[data-app-ready]')).toHaveAttribute('data-app-ready', 'true');
        await changeEncounter(page, switchTo);
        await expect(nodes).toHaveCount(2);
        await expectRecommendations(nodes.first(), nextFirstSlot, labels);
      }

      await page.goto(`${prefix}/endgame/moc/100/?encounter=1`);
      const historical = page.locator('[data-battle-slot]');
      await expect(historical).toHaveCount(1);
      await expect(historical).toHaveAttribute('data-battle-slot', '1');
      await expectRecommendations(historical, ['Physical', 'Wind', 'Imaginary'], labels);

      const aa = JSON.parse(
        readFileSync(`src/lib/generated/views/${locale}/endgame/aa.json`, 'utf8')
      ) as EndgameDatasetByMode['aa'];
      const season = aa.groups.find(({ groupId }) => groupId === 12)!;
      const [initial] = arbitrationSamples[0];
      await page.goto(`${prefix}/endgame/aa/12/?encounter=${encodeURIComponent(initial)}`);
      await expect(page.locator('[data-app-ready]')).toHaveAttribute('data-app-ready', 'true');
      const detail = page.locator('[data-aa-stage-detail]');
      for (const [id, elements] of arbitrationSamples) {
        if (id !== initial) await changeEncounter(page, id);
        const encounterTitle = season.encounters.find((encounter) => encounter.id === id)?.name;
        expect(encounterTitle).toBeTruthy();
        await expect(detail.getByRole('heading', { level: 2 }).first()).toHaveText(
          gameTextToPlain(encounterTitle)
        );
        await expectRecommendations(detail, elements, labels);
      }
    });
  }
}
