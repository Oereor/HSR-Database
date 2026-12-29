import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  chromium,
  errors as playwrightErrors,
  type Response as BrowserResponse
} from '@playwright/test';
import { unstable_readConfig } from 'wrangler';
import {
  expectResponse,
  expectStatus,
  probeStaticVersion,
  smokeBody,
  smokeFailure,
  smokeRequest,
  statusCanPropagate,
  type SmokeBudget
} from './cloudflare-edge-smoke.js';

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
const immutableCache = 'public, max-age=31536000, immutable';
const browserTimeout = 15_000;

function immutableAssets(html: string, page: URL) {
  const assets = new Set<string>();
  // SvelteKit emits relative links as well as quoted inline import specifiers.
  const references =
    /(["'])([^"'\s<>]*_app\/immutable\/[\w/.-]+\.(?:js|css)(?:[?#][^"'\s<>]*)?)\1/g;
  for (const match of html.matchAll(references)) {
    const url = URL.parse(match[2], page);
    if (url?.origin === page.origin && url.pathname.startsWith('/_app/immutable/')) {
      url.hash = '';
      assets.add(url.href);
    }
  }
  return assets;
}

async function checkImmutableAssets(assets: Set<string>, request: ReturnType<typeof smokeRequest>) {
  const urls = [...assets];
  for (let offset = 0; offset < urls.length; offset += 16) {
    const results = await Promise.allSettled(
      urls.slice(offset, offset + 16).map(async (href) => {
        const url = new URL(href);
        const css = url.pathname.endsWith('.css');
        const response = await request(url, { method: 'HEAD', redirect: 'manual' });
        expectStatus(response, url, 200);
        expectResponse(
          (css ? /text\/css/ : /(?:text|application)\/(?:java|ecma)script/).test(
            response.headers.get('content-type') ?? ''
          ),
          `Expected an immutable ${css ? 'CSS' : 'JavaScript'} resource`,
          url,
          response
        );
        expectResponse(
          response.headers.get('cache-control') === immutableCache,
          'Expected immutable cache control',
          url,
          response
        );
      })
    );
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  }
}

export async function staticSmoke(
  origin: URL,
  { preview, stableOnly, budget }: { preview: boolean; stableOnly: boolean; budget?: SmokeBudget }
) {
  const request = smokeRequest(origin, 15_000, budget);

  const pageAssets = new Map<string, Set<string>>();
  for (const page of ['/', '/en/', detail, englishDetail]) {
    const url = new URL(page, origin);
    const response = await request(url);
    expectStatus(response, url, 200);
    expectResponse(
      /text\/html/.test(response.headers.get('content-type') ?? ''),
      'Expected an HTML page',
      url,
      response
    );
    expectResponse(
      (response.headers.get('x-robots-tag')?.includes('noindex') ?? false) === preview,
      'Unexpected robots policy',
      url,
      response
    );
    const html = await smokeBody(response, url, 'text');
    expectResponse(
      html.includes(`rel="canonical" href="${publicOrigin}${page}"`),
      'Expected the canonical URL',
      url,
      response
    );
    expectResponse(
      html.includes('hreflang="zh-CN"') && html.includes('hreflang="en"'),
      'Expected both locale alternates',
      url,
      response
    );
    const assets = immutableAssets(html, url);
    expectResponse(
      [...assets].some((href) => new URL(href).pathname.endsWith('.js')),
      'Expected a prerendered immutable client chunk',
      url,
      response
    );
    pageAssets.set(page, assets);
  }

  for (const page of [detail, englishDetail]) {
    const url = new URL(`${page.slice(0, -1)}?smoke=1`, origin);
    const redirect = await request(url, { redirect: 'manual' });
    expectStatus(redirect, url, 307);
    expectResponse(
      URL.parse(redirect.headers.get('location') ?? '', origin)?.href ===
        new URL(`${page}?smoke=1`, origin).href,
      'Expected the trailing-slash redirect',
      url,
      redirect
    );
  }
  const api = new URL('/api/player?uid=100000001', origin);
  const apiRedirect = await request(api, { redirect: 'manual' });
  expectStatus(apiRedirect, api, 308);
  const location = URL.parse(apiRedirect.headers.get('location') ?? '', origin);
  expectResponse(
    location?.search === api.search && location.pathname === '/api/player/',
    'Expected the canonical Player route redirect to preserve the query',
    api,
    apiRedirect
  );
  for (const file of errors) {
    const url = new URL(file, origin);
    expectStatus(await request(url), url, 404);
  }
  for (const file of ['/robots.txt', '/sitemap.xml']) {
    const url = new URL(file, origin);
    const response = await request(url);
    expectStatus(response, url, 200);
    expectResponse(
      (await smokeBody(response, url, 'text')).includes(publicOrigin),
      'Expected the canonical site origin',
      url,
      response
    );
  }
  const searchUrl = new URL('/generated/en/search.json', origin);
  const search = await request(searchUrl);
  expectStatus(search, searchUrl, 200);
  const searchIndex = (await smokeBody(search, searchUrl, 'json')) as {
    endgameTargets?: { id: string }[];
  } | null;
  const target = searchIndex?.endgameTargets?.[0]?.id;
  expectResponse(
    typeof target === 'string' && /^[\w.-]+$/.test(target),
    'Expected an endgame occurrence ID',
    searchUrl,
    search
  );
  const occurrenceUrl = new URL(`/generated/en/endgame-occurrences/${target}`, origin);
  const occurrence = await request(occurrenceUrl);
  expectStatus(occurrence, occurrenceUrl, 200);
  expectResponse(
    /application\/json/.test(occurrence.headers.get('content-type') ?? '') &&
      typeof (await smokeBody(occurrence, occurrenceUrl, 'json')) === 'object',
    'Expected a JSON occurrence object',
    occurrenceUrl,
    occurrence
  );
  const imageUrl = new URL('/generated-assets/branding/train-party.png', origin);
  const image = await request(imageUrl, { method: 'HEAD' });
  expectStatus(image, imageUrl, 200);
  expectResponse(
    /image\/png/.test(image.headers.get('content-type') ?? ''),
    'Expected a PNG branding asset',
    imageUrl,
    image
  );
  await checkImmutableAssets(
    new Set([...pageAssets.values()].flatMap((assets) => [...assets])),
    request
  );
  if (!stableOnly) {
    const { default: playerReferences } = await import(
      '../../src/lib/generated/runtime/player-reference-urls.json',
      { with: { type: 'json' } }
    );
    for (const reference of [playerReferences.runtime, playerReferences.ratings]) {
      const url = new URL(reference, origin);
      const resource = await request(url, { method: 'HEAD' });
      expectStatus(resource, url, 200);
      expectResponse(
        /application\/json/.test(resource.headers.get('content-type') ?? ''),
        'Expected a JSON Player reference resource',
        url,
        resource
      );
      expectResponse(
        resource.headers.get('cache-control') === immutableCache,
        'Expected immutable cache control',
        url,
        resource
      );
    }
  }

  await browserSmoke(origin, pageAssets.get(englishDetail)!, budget);
}

function browserResponse(response: BrowserResponse) {
  return { status: response.status(), headers: new Headers(response.headers()) };
}

async function browserSmoke(origin: URL, expectedAssets: Set<string>, budget?: SmokeBudget) {
  const timeout = () =>
    Math.max(1, Math.min(browserTimeout, budget?.remainingMs() ?? browserTimeout));
  const env = { ...process.env };
  delete env.CLOUDFLARE_API_TOKEN;
  delete env.CLOUDFLARE_ACCOUNT_ID;
  budget?.signal.throwIfAborted();
  const browser = await chromium.launch({ env, timeout: timeout() });
  let closing: Promise<void> | undefined;
  function abort() {
    closing = browser.close();
    // The finally block awaits the same close operation.
    void closing.catch(() => {});
  }
  budget?.signal.addEventListener('abort', abort, { once: true });
  try {
    budget?.signal.throwIfAborted();
    const page = await browser.newPage();
    const url = new URL(`${englishDetail.slice(0, -1)}?smoke=1`, origin);
    const failures: ReturnType<typeof smokeFailure>[] = [];
    const isClientAsset = (kind: string, href: string) => {
      const resource = new URL(href);
      return (
        resource.origin === origin.origin &&
        (kind === 'script' ||
          (kind === 'stylesheet' && resource.pathname.startsWith('/_app/immutable/')))
      );
    };
    page.on('response', (response) => {
      if (
        response.status() >= 400 &&
        isClientAsset(response.request().resourceType(), response.url())
      )
        failures.push(
          smokeFailure(
            'Browser client asset request failed',
            new URL(response.url()),
            statusCanPropagate(response.status()),
            browserResponse(response)
          )
        );
    });
    page.on('requestfailed', (request) => {
      if (isClientAsset(request.resourceType(), request.url()))
        failures.push(
          smokeFailure(
            'Browser client asset request did not complete',
            new URL(request.url()),
            true
          )
        );
    });
    page.on('pageerror', (error) => {
      const moduleLoad = /dynamically imported module|module script|loading (?:a )?chunk/i.test(
        error.message
      );
      failures.push(
        smokeFailure(
          moduleLoad ? 'Browser module load failed' : 'Browser script error',
          new URL(page.url()),
          moduleLoad
        )
      );
    });
    let navigation: BrowserResponse | null = null;
    try {
      navigation = await page.goto(url.href, { timeout: timeout() });
      if (!navigation || navigation.status() !== 200)
        throw smokeFailure(
          'Expected the browser page to return HTTP 200',
          url,
          !navigation || statusCanPropagate(navigation.status()),
          navigation ? browserResponse(navigation) : undefined
        );
      const pageUrl = new URL(page.url());
      if (pageUrl.pathname !== englishDetail || pageUrl.origin !== origin.origin)
        throw smokeFailure(
          'Unexpected browser redirect target',
          url,
          false,
          browserResponse(navigation)
        );
      const assets = immutableAssets(await navigation.text(), pageUrl);
      if (
        assets.size !== expectedAssets.size ||
        [...assets].some((asset) => !expectedAssets.has(asset))
      )
        throw smokeFailure(
          'Browser HTML references different immutable assets',
          pageUrl,
          true,
          browserResponse(navigation)
        );
      await page.locator('main h1').first().waitFor({ timeout: timeout() });
      await page.locator('.site-shell[data-app-ready="true"]').waitFor({ timeout: timeout() });
    } catch (error) {
      budget?.signal.throwIfAborted();
      if (failures.length) throw failures.find((failure) => !failure.retryable) ?? failures[0];
      if (
        error instanceof playwrightErrors.TimeoutError ||
        (error instanceof Error && /net::ERR_/.test(error.message))
      )
        throw smokeFailure(
          'Browser navigation or hydration did not complete',
          url,
          true,
          navigation ? browserResponse(navigation) : undefined
        );
      throw error;
    }
    if (failures.length) throw failures.find((failure) => !failure.retryable) ?? failures[0];
    const missingUrl = new URL(errors[0], origin);
    const missing = await page.goto(missingUrl.href, { timeout: timeout() });
    if (missing?.status() !== 404)
      throw smokeFailure(
        'Expected the missing browser page to return HTTP 404',
        missingUrl,
        !missing || statusCanPropagate(missing.status()),
        missing ? browserResponse(missing) : undefined
      );
  } finally {
    budget?.signal.removeEventListener('abort', abort);
    await (closing ?? browser.close());
  }
}

async function localSmoke(run: (origin: URL) => Promise<void>, preview: boolean) {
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
    await run(origin);
    const noProxy = await fetch(new URL('/api/player/', origin), {
      signal: AbortSignal.timeout(15_000)
    });
    assert.equal(noProxy.status, 404, 'The static app must not serve the canonical Player API');
  } finally {
    await mf.dispose();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const args = process.argv.slice(2);
  const preview = args.includes('--preview');
  const url = args.find((arg) => !arg.startsWith('--'));
  const expectedSha = args
    .find((arg) => arg.startsWith('--expected-sha='))
    ?.slice('--expected-sha='.length);
  const stableOnly = args.includes('--stable-only');
  async function run(origin: URL) {
    const request = smokeRequest(origin, 15_000);
    if (expectedSha) await probeStaticVersion(origin, expectedSha, request);
    await staticSmoke(origin, { preview, stableOnly });
    if (expectedSha) await probeStaticVersion(origin, expectedSha, request);
    console.log(`[cloudflare:smoke] passed ${origin.origin}`);
  }

  if (url) await run(new URL(url));
  else await localSmoke(run, preview);
}
