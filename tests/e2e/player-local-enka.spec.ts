import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { LightCone } from '../../src/lib/domain/types.js';
import type { PlayerProfile } from '../../src/lib/player/contract.js';
import { createPlayerComputer } from '../../src/lib/player/compute.js';
import type {
  PlayerRatingsData,
  PlayerReferenceUrls
} from '../../src/lib/player/compute-resources.js';
import type { PlayerRuntimeData } from '../../src/lib/player/runtime-data.js';

const directory = process.env.PLAYER_MOCK_DIR;
const files =
  process.env.PLAYER_MOCK_ENABLED === '1' && directory
    ? readdirSync(directory)
        .filter((file) => /^\d{9}-Enka\.json$/.test(file))
        .sort()
    : [];

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
for (const [sample, file] of files.entries())
  for (const prefix of ['', '/en']) {
    test(`local Enka sample ${sample + 1} ${prefix ? 'en' : 'zh-CN'}`, async ({ page }) => {
      test.setTimeout(120_000);
      const errors: string[] = [];
      let requests = 0;
      let external = 0;
      let responseBody: PlayerProfile | undefined;
      page.on('pageerror', () => errors.push('pageerror'));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push('console-error');
      });
      await page.route('**/*', async (route) => {
        if (!['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname)) {
          external++;
          await route.abort();
        } else await route.continue();
      });
      page.on('response', async (response) => {
        if (new URL(response.url()).pathname === '/api/player/') {
          requests++;
          expect(response.headers()['cache-control']).toBe('no-store');
          const urls = JSON.parse(
            readFileSync('src/lib/generated/runtime/player-reference-urls.json', 'utf8')
          ) as PlayerReferenceUrls;
          const runtime = JSON.parse(
            readFileSync(`static${urls.runtime}`, 'utf8')
          ) as PlayerRuntimeData;
          const ratings = JSON.parse(
            readFileSync(`static${urls.ratings}`, 'utf8')
          ) as PlayerRatingsData;
          responseBody = await createPlayerComputer(runtime, ratings)(
            await response.json(),
            file.slice(0, 9)
          );
        }
      });
      await page.goto(`${prefix}/player/?uid=${file.slice(0, 9)}`);
      const links = page.locator('.player-characters a.entity-overview-card');
      await expect.poll(() => Boolean(responseBody?.characters.length)).toBe(true);
      const profile = responseBody!;
      await expect(links).toHaveCount(profile.characters.length);
      for (const character of profile.characters) {
        expect(character.relicScore).toMatchObject({ version: 3, algorithmVersion: 3 });
        const href = `${prefix}/characters/${character.characterId}/?uid=${profile.uid}&build=${encodeURIComponent(character.buildId)}`;
        await page
          .locator('.player-characters a')
          .filter({ hasNot: page.locator('[data-unused]') })
          .evaluateAll((elements, target) => {
            const anchor = elements.find((element) => element.getAttribute('href') === target) as
              HTMLAnchorElement | undefined;
            if (!anchor) throw new Error('Anonymous sample navigation link missing');
            anchor.click();
          }, href);
        const summary = page.locator('[data-player-relic-score-summary]');
        await expect(summary).toHaveAttribute('data-player-algorithm-version', '3');
        await expect(summary).not.toContainText('V2');
        await expect(page.locator('[data-player-rating-v2-details]')).toHaveCount(0);
        await expect(page.locator('[data-player-relic-slot]')).toHaveCount(6);
        await expect(page.locator('[data-player-stats-panel]')).toBeVisible();
        const card = page.locator('[data-player-light-cone]');
        await expect(card).toBeVisible();
        const equipment = character.lightCone;
        if (equipment) {
          const { lightConeId, level, promotion, rank } = equipment;
          const locale = prefix ? 'en' : 'zh-CN';
          const projected = JSON.parse(
            readFileSync(
              new URL(
                `../../src/lib/generated/views/${locale}/details/light-cones/${lightConeId}.json`,
                import.meta.url
              ),
              'utf8'
            )
          ) as LightCone;
          await expect(card).toHaveAttribute('data-player-light-cone', lightConeId);
          await expect(card.getByRole('link')).toHaveAttribute(
            'href',
            `${prefix}/light-cones/${lightConeId}/?level=${level}&rank=${rank}`
          );
          await expect(card.locator(`[data-player-light-cone-level="${level}"]`)).toBeVisible();
          await expect(
            card.locator(`[data-player-light-cone-promotion="${promotion}"]`)
          ).toBeVisible();
          await expect(card.locator(`[data-player-light-cone-rank="${rank}"]`)).toBeVisible();
          await expect(card.locator('[data-player-light-cone-artwork] img')).toHaveAttribute(
            'src',
            `/generated-assets/light-cones/portrait/${lightConeId}.webp`
          );
          const growth = projected.baseStats.stages[promotion];
          for (const key of ['hp', 'attack', 'defence'] as const) {
            const value = growth[key].base + growth[key].perLevel * (level - 1);
            const expected = Math.round(Number(value.toFixed(6))).toLocaleString(locale);
            await expect(card.locator(`[data-base-stat="${key}"] dd`)).toHaveText(expected);
          }
          const rankTokens = projected.passive.superimposition.levels.find(
            ({ level }) => level === rank
          )!.descriptionTokens;
          const description = card.locator('.levelled-description');
          await expect(description).not.toBeEmpty();
          await expect(description.locator('.scaling-value')).toHaveText(
            rankTokens.filter((token) => token.type === 'scaling-value').map((token) => token.value)
          );
        } else {
          await expect(card).toHaveAttribute('data-player-light-cone', 'empty');
          await expect(card.getByRole('link')).toHaveCount(0);
        }
        const score = character.relicScore!;
        if (score.build.status === 'available') {
          await expect(summary.locator('[data-player-build-score]')).toHaveText(
            score.build.score.toFixed(1)
          );
          await expect(summary.locator('[data-player-score-breakdown] dd')).toHaveText([
            `${Math.round(score.build.statCompletion * 100)}%`,
            `${Math.round(score.build.setIntegrity * 100)}%`
          ]);
        } else await expect(summary.locator('[data-player-build-score-unavailable]')).toBeVisible();
        for (const [slot, piece] of Object.entries(score.pieces))
          if (piece.status === 'available') {
            await expect(
              page.locator(
                `[data-player-relic-slot="${slot}"] [data-player-relic-piece-score] strong`
              )
            ).toHaveText(piece.score.toFixed(1));
            expect(piece.score >= 0 && piece.score <= 100).toBe(true);
          }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth
          )
        ).toBeLessThanOrEqual(1);
        await page.locator('.player-context-notice a').click();
        await expect(links).toHaveCount(profile.characters.length);
      }
      expect(requests).toBe(1);
      await page.reload();
      await expect.poll(() => requests).toBe(2);
      expect(external).toBe(0);
      expect(errors).toEqual([]);
    });
  }
