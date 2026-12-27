import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from '@playwright/test';
import { unstable_readConfig } from 'wrangler';

const publicOrigin = 'https://hsrarchive.cc';
const detail = '/characters/1001/';
const englishDetail = `/en${detail}`;
const errors = [
  '/cloudflare-smoke-missing/',
  '/generated-assets/missing.webp',
  '/api/cloudflare-smoke-missing/',
  '/.env',
  '/data/relic-score/v2/farming-benchmarks.json'
];

async function smoke(origin: URL, preview: boolean, stableOnly: boolean, expectedSha?: string) {
  async function request(path: string, init?: RequestInit) {
    return fetch(new URL(path, origin), { signal: AbortSignal.timeout(15_000), ...init });
  }

  let immutable: string | undefined;
  for (const page of ['/', '/en/', detail, englishDetail]) {
    const response = await request(page);
    assert.equal(response.status, 200, page);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(response.headers.get('x-robots-tag')?.includes('noindex') ?? false, preview);
    const html = await response.text();
    assert.ok(html.includes(`rel="canonical" href="${publicOrigin}${page}"`), page);
    assert.ok(html.includes('hreflang="zh-CN"') && html.includes('hreflang="en"'), page);
    immutable ??= html.match(/\/_app\/immutable\/[\w/.-]+\.js/)?.[0];
  }

  for (const page of [detail, englishDetail]) {
    const redirect = await request(`${page.slice(0, -1)}?smoke=1`, { redirect: 'manual' });
    assert.equal(redirect.status, 307);
    assert.equal(
      new URL(redirect.headers.get('location')!, origin).href,
      new URL(`${page}?smoke=1`, origin).href
    );
  }
  const apiRedirect = await request('/api/player?uid=100000001', { redirect: 'manual' });
  assert.equal(apiRedirect.status, 308);
  assert.equal(new URL(apiRedirect.headers.get('location')!, origin).search, '?uid=100000001');
  assert.equal(new URL(apiRedirect.headers.get('location')!, origin).pathname, '/api/player/');
  for (const url of errors) {
    const response = await request(url);
    assert.equal(response.status, 404, url);
  }
  if (expectedSha) {
    const version = await request(`/_app/version.json?release=${expectedSha}`, {
      cache: 'no-store'
    });
    assert.equal(version.status, 200);
    assert.equal((await version.json()).version, expectedSha, 'Unexpected static build version');
  }
  for (const file of ['/robots.txt', '/sitemap.xml']) {
    const response = await request(file);
    assert.equal(response.status, 200, file);
    assert.ok((await response.text()).includes(publicOrigin), file);
  }
  const search = await request('/generated/en/search.json');
  assert.equal(search.status, 200);
  const searchIndex = (await search.json()) as { endgameTargets: { id: string }[] };
  const occurrence = await request(
    `/generated/en/endgame-occurrences/${searchIndex.endgameTargets[0].id}`
  );
  assert.equal(occurrence.status, 200);
  assert.match(occurrence.headers.get('content-type') ?? '', /application\/json/);
  assert.equal(typeof (await occurrence.json()), 'object');
  const image = await request('/generated-assets/branding/train-party.png', { method: 'HEAD' });
  assert.equal(image.status, 200);
  assert.match(image.headers.get('content-type') ?? '', /image\/png/);
  assert.ok(immutable, 'expected a prerendered immutable client chunk');
  const chunk = await request(immutable, { method: 'HEAD' });
  assert.equal(chunk.status, 200);
  assert.equal(chunk.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  if (!stableOnly) {
    const { default: playerReferences } = await import(
      '../../src/lib/generated/runtime/player-reference-urls.json',
      { with: { type: 'json' } }
    );
    for (const url of [playerReferences.runtime, playerReferences.ratings]) {
      const resource = await request(url, { method: 'HEAD' });
      assert.equal(resource.status, 200);
      assert.match(resource.headers.get('content-type') ?? '', /application\/json/);
      assert.equal(resource.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    }
  }

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const browserErrors: string[] = [];
    page.on('pageerror', (error) => browserErrors.push(error.message));
    const response = await page.goto(new URL(`${englishDetail.slice(0, -1)}?smoke=1`, origin).href);
    assert.equal(response?.status(), 200);
    assert.equal(new URL(page.url()).pathname, englishDetail);
    await page.locator('main h1').first().waitFor({ timeout: 15_000 });
    assert.deepEqual(browserErrors, []);
    const missing = await page.goto(new URL(errors[0], origin).href);
    assert.equal(missing?.status(), 404);
  } finally {
    await browser.close();
  }
  console.log(`[cloudflare:smoke] passed ${origin.origin}`);
}

const args = process.argv.slice(2);
const preview = args.includes('--preview');
const url = args.find((arg) => !arg.startsWith('--'));
const expectedSha = args.find((arg) => arg.startsWith('--expected-sha='))?.split('=')[1];
const stableOnly = args.includes('--stable-only');
if (url) {
  await smoke(new URL(url), preview, stableOnly, expectedSha);
} else {
  // Run the exact asset router shipped with Wrangler without loading repository dotenv files.
  const requireWrangler = createRequire(
    createRequire(import.meta.url).resolve('wrangler/package.json')
  );
  const { Miniflare, convertV4MiniflareOptions } = requireWrangler('miniflare');
  const config = unstable_readConfig({
    config: 'wrangler.jsonc',
    env: preview ? 'preview' : 'production'
  });
  const player = unstable_readConfig({
    config: 'wrangler.player.jsonc',
    env: preview ? 'preview' : 'production'
  });
  const assets = config.assets;
  const target = preview ? 'preview' : 'production';
  const hostname = preview ? 'cf-preview.hsrarchive.cc' : 'hsrarchive.cc';
  assert.ok(config.name && config.compatibility_date && assets?.directory && !config.main);
  assert.ok(!assets.run_worker_first, 'Static assets must bypass application Workers');
  assert.ok(player.main, 'Expected a separate Player API Worker');
  assert.equal(config.name, `hsr-database-static-${target}`);
  assert.equal(player.name, `hsr-database-player-${target}`);
  for (const worker of [config, player]) {
    assert.equal(worker.workers_dev, false);
    assert.equal(worker.preview_urls, false);
  }
  assert.deepEqual(config.routes, [{ pattern: hostname, custom_domain: true }]);
  assert.deepEqual(
    player.routes,
    [{ pattern: `${hostname}/api/player/*`, zone_name: 'hsrarchive.cc' }],
    'The Player Worker must serve only its API route'
  );
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      name: config.name,
      host: '127.0.0.1',
      cf: false,
      script: 'export default {fetch(){throw new Error("Unexpected Worker invocation")}}',
      modules: true,
      compatibilityDate: config.compatibility_date,
      assets: {
        directory: assets.directory,
        routerConfig: { has_user_worker: false },
        assetConfig: {
          html_handling: assets.html_handling,
          not_found_handling: assets.not_found_handling
        }
      }
    })
  );
  try {
    const origin = await mf.ready;
    await smoke(origin, preview, stableOnly, expectedSha);
    const noProxy = await fetch(new URL('/api/player/', origin), {
      signal: AbortSignal.timeout(15_000)
    });
    assert.equal(noProxy.status, 404, 'The static app must not serve the canonical Player API');
  } finally {
    await mf.dispose();
  }
}
