import { EventEmitter } from 'node:events';
import { chromium } from '@playwright/test';
import { afterEach, expect, it, vi } from 'vitest';
import {
  retryEdgeSmoke,
  type SmokeBudget
} from '../../scripts/deployment/cloudflare-edge-smoke.js';
import { remoteSmoke } from '../../scripts/deployment/cloudflare-release.js';

const origin = new URL('https://hsrarchive.cc');
const expectedSha = 'a'.repeat(40);
const oldSha = 'b'.repeat(40);
const detail = '/en/characters/1001/';
const key = '/_app/immutable/entry/start.Hash.js';
const detailChunk = '/_app/immutable/chunks/detail.Hash.js';
const versionPath = '/_app/version.json';
const assetHeaders = {
  'content-type': 'application/javascript',
  'cache-control': 'public, max-age=31536000, immutable',
  'cf-ray': 'asset-ray-XYZ',
  'set-cookie': 'private-cookie=private-value'
};
const budget: SmokeBudget = { signal: new AbortController().signal, remainingMs: () => 120_000 };

function html(path: string) {
  return `<link rel="canonical" href="${origin.origin}${path}">
          <link hreflang="zh-CN"><link hreflang="en">
          <link rel="modulepreload" href="${key}">
          ${path === detail ? `<script>import('../../../${detailChunk.slice(1)}?private-query=value')</script>` : ''}`;
}

function mockEdge({
  versions = [],
  assetStatuses = [],
  routingStatuses = [],
  browserAssetStatus,
  browserDocument = html(detail)
}: {
  versions?: string[];
  assetStatuses?: number[];
  routingStatuses?: number[];
  browserAssetStatus?: number;
  browserDocument?: string;
} = {}) {
  const requests: string[] = [];
  let detailChecks = 0;
  let versionChecks = 0;
  let routingChecks = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL, init: RequestInit) => {
      const { pathname, search } = input;
      requests.push(`${init.method ?? 'GET'} ${pathname}`);
      if (pathname === versionPath)
        return Response.json(
          { version: versions[versionChecks++] ?? expectedSha },
          {
            headers: { 'cf-ray': 'version-ray-XYZ', 'cache-control': 'no-cache' }
          }
        );
      if (pathname === key || pathname === detailChunk)
        return new Response(null, {
          status: pathname === detailChunk ? (assetStatuses[detailChecks++] ?? 200) : 200,
          headers: assetHeaders
        });
      if (['/', '/en/', '/characters/1001/', detail].includes(pathname))
        return new Response(html(pathname), { headers: { 'content-type': 'text/html' } });
      if (['/characters/1001', detail.slice(0, -1), '/api/player'].includes(pathname)) {
        return new Response(null, {
          status: pathname === '/api/player' ? 308 : 307,
          headers: { location: `${pathname}/${search}` }
        });
      }
      if (pathname === '/api/player/') {
        if (init.method === 'POST')
          return new Response(null, { status: 405, headers: { allow: 'GET' } });
        return Response.json(
          { error: { code: 'INVALID_UID', retryable: false } },
          {
            status: routingStatuses[routingChecks++] ?? 400
          }
        );
      }
      if (pathname === '/robots.txt' || pathname === '/sitemap.xml')
        return new Response(origin.origin);
      if (pathname === '/generated/en/search.json')
        return Response.json({ endgameTargets: [{ id: 'example' }] });
      if (pathname === '/generated/en/endgame-occurrences/example') return Response.json({});
      if (pathname === '/generated-assets/branding/train-party.png')
        return new Response(null, {
          headers: { 'content-type': 'image/png' }
        });
      return new Response(null, { status: 404 });
    })
  );

  let pageUrl = new URL(detail, origin).href;
  const locator = vi.fn((selector: string) => ({
    first: () => ({ waitFor: async () => {} }),
    waitFor: async () => {
      if (selector !== '.site-shell[data-app-ready="true"]' || browserAssetStatus === undefined)
        return;
      const response = {
        status: () => browserAssetStatus,
        url: () => new URL(detailChunk + '?private-query=value', origin).href,
        request: () => ({ resourceType: () => 'script' }),
        headers: () => assetHeaders
      };
      page.emit('response', response);
      page.emit(
        'pageerror',
        new Error('Failed to fetch dynamically imported module: ' + response.url())
      );
    }
  }));
  const page = Object.assign(new EventEmitter(), {
    url: () => pageUrl,
    goto: async (href: string) => {
      const url = new URL(href);
      const missing = url.pathname === '/cloudflare-smoke-missing/';
      if (!url.pathname.endsWith('/')) url.pathname += '/';
      pageUrl = url.href;
      return {
        status: () => (missing ? 404 : 200),
        headers: () => ({ 'content-type': 'text/html' }),
        text: async () => browserDocument
      };
    },
    locator
  });
  // Preserve the listener lifecycle of a fresh page on each retry.
  vi.spyOn(chromium, 'launch').mockImplementation(async () => {
    page.removeAllListeners();
    return {
      newPage: async () => page,
      close: async () => {}
    } as unknown as Awaited<ReturnType<typeof chromium.launch>>;
  });
  return { requests, locator };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('retries stale SHA and an HTML-referenced asset 404, then passes one complete round', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const { requests, locator } = mockEdge({ versions: [oldSha], assetStatuses: [404, 200] });
  const verify = vi.fn((attempt: SmokeBudget) =>
    remoteSmoke(origin, false, true, attempt, expectedSha)
  );
  const result = expect(retryEdgeSmoke('rollback', verify)).resolves.toBeUndefined();
  await vi.runAllTimersAsync();
  await result;

  expect(verify).toHaveBeenCalledTimes(3);
  expect(requests.filter((request) => request === `HEAD ${detailChunk}`)).toHaveLength(2);
  expect(locator).toHaveBeenCalledWith('.site-shell[data-app-ready="true"]');
  expect(requests.slice(-3)).toEqual([
    'GET /api/player/',
    'POST /api/player/',
    `GET ${versionPath}`
  ]);
  expect(chromium.launch).toHaveBeenCalledTimes(1);
});

it('does not accept a successful Player check when the closing version probe disagrees', async () => {
  const { requests } = mockEdge({ versions: [expectedSha, oldSha] });
  await expect(remoteSmoke(origin, false, true, budget, expectedSha)).rejects.toMatchObject({
    retryable: true,
    message: expect.stringContaining(`expected SHA ${expectedSha}, actual ${oldSha}`)
  });
  expect(requests.slice(-3)).toEqual([
    'GET /api/player/',
    'POST /api/player/',
    `GET ${versionPath}`
  ]);
});

it('rejects a Player routing failure even after Static and hydration pass', async () => {
  const { requests } = mockEdge({ routingStatuses: [404] });
  await expect(remoteSmoke(origin, false, true, budget, expectedSha)).rejects.toMatchObject({
    retryable: true,
    message: expect.stringContaining(
      'Expected HTTP 400 | https://hsrarchive.cc/api/player/ | HTTP 404'
    )
  });
  expect(requests.at(-1)).toBe('GET /api/player/');
});

it('rejects when browser HTML uses a different immutable asset set', async () => {
  mockEdge({
    browserDocument: html(detail).replace(detailChunk.slice(1), '_app/immutable/chunks/stale.js')
  });
  await expect(remoteSmoke(origin, false, true, budget, expectedSha)).rejects.toMatchObject({
    retryable: true,
    message: expect.stringContaining('Browser HTML references different immutable assets')
  });
});

it.each([{ assetStatuses: [404] }, { browserAssetStatus: 404 }])(
  'reports a missing immutable asset with public response details for %o',
  async (failure) => {
    mockEdge(failure);
    const error = await remoteSmoke(origin, false, true, budget, expectedSha).catch(
      (cause: unknown) => cause
    );
    expect(error).toMatchObject({ retryable: true });
    expect(String(error)).toContain(origin.origin + detailChunk);
    expect(String(error)).toContain('HTTP 404');
    expect(String(error)).toContain('cf-ray="asset-ray-XYZ"');
    expect(String(error)).toContain('cache-control=');
    expect(String(error)).not.toMatch(/private-query|private-value/);
  }
);
