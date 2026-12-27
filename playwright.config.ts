import { defineConfig, devices } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { previewOrigin } from './scripts/dev/preview-address.js';
import { CHANGELOG_READ_IDS_KEY } from './src/lib/domain/changelog.js';

const changelogIds = readdirSync(new URL('./src/lib/content/changelog/zh-CN/', import.meta.url))
  .filter((file) => file.endsWith('.svx'))
  .map((file) => file.slice(0, -4));
const localMock = process.env.PLAYER_MOCK_ENABLED === '1';
const baseURL = localMock ? 'http://127.0.0.1:4174' : previewOrigin;
const reuseBuild = process.env.PLAYWRIGHT_REUSE_BUILD === '1';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  retries: 1,
  reporter: localMock ? 'line' : 'html',
  use: {
    baseURL,
    trace: localMock ? 'off' : 'on-first-retry',
    storageState: {
      cookies: [],
      origins: [
        {
          origin: baseURL,
          localStorage: [{ name: CHANGELOG_READ_IDS_KEY, value: JSON.stringify(changelogIds) }]
        }
      ]
    }
  },
  webServer: {
    command: localMock
      ? 'pnpm dev --host 127.0.0.1 --port 4174'
      : `${reuseBuild ? '' : 'pnpm build && '}pnpm preview --strictPort`,
    url: baseURL,
    reuseExistingServer: localMock || (!reuseBuild && !process.env.CI),
    timeout: 180_000
  },
  projects: [
    {
      name: 'desktop-chromium',
      testIgnore: '**/ci-smoke.spec.ts',
      use: { ...devices['Desktop Chrome'] }
    },
    {
      name: 'mobile-chromium',
      testIgnore: '**/ci-smoke.spec.ts',
      use: { ...devices['Pixel 5'] }
    },
    {
      name: 'ruby-webkit',
      testMatch: '**/relic-detail.spec.ts',
      grep: /relic Ruby annotations/,
      use: { ...devices['iPhone 13'] }
    },
    {
      name: 'ci-smoke',
      testMatch: '**/ci-smoke.spec.ts',
      use: { ...devices['Desktop Chrome'] }
    }
  ]
});
