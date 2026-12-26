import { createHash } from 'node:crypto';
import { lstat, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DataManifest } from '../../src/lib/domain/types.js';
import {
  isGeneratedAssetUrl,
  type VisualAssetManifest
} from '../../src/lib/domain/visual-assets.js';
import { assetManifestPath } from '../assets/paths.js';
import { siteRoot } from './prepare.js';

const maxFiles = 20_000;
const maxAssetBytes = 25 * 1024 * 1024;
const buildRoot = path.join(siteRoot, 'build');
const clientRoot = path.join(siteRoot, '.svelte-kit/output/client');

export function cloudflareTarget(value: string | undefined) {
  if (!value) return undefined;
  if (value === 'preview' || value === 'production') return value;
  throw new Error(`Unknown HSR_CLOUDFLARE_TARGET: ${value}`);
}

async function listFiles(root: string, directory = root): Promise<string[]> {
  if (!(await lstat(directory)).isDirectory())
    throw new Error(`Expected a real directory: ${directory}`);
  const files: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const location = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(root, location)));
    else if (entry.isFile()) files.push(path.relative(root, location).replaceAll('\\', '/'));
    else throw new Error(`Non-regular deployment entry: ${location}`);
  }
  return files;
}

export async function verifyCloudflareInventory(root: string, expected: Set<string>) {
  const files = await listFiles(root);
  const found = new Set(files);
  const missing = [...expected].filter((file) => !found.has(file));
  const unexpected = files.filter((file) => !expected.has(file));
  if (missing.length || unexpected.length)
    throw new Error(
      `Cloudflare inventory mismatch. Missing (${missing.length}): ${missing.slice(0, 10).join(', ')}. ` +
        `Unexpected (${unexpected.length}): ${unexpected.slice(0, 10).join(', ')}`
    );

  const publicFiles = files.filter((file) => file !== '_headers' && file !== '_redirects');
  if (publicFiles.length > maxFiles) throw new Error(`Cloudflare Free asset limit: ${maxFiles}`);
  let bytes = 0;
  let largest = { file: '', bytes: 0 };
  for (const file of publicFiles) {
    const info = await lstat(path.join(root, file));
    if (!info.isFile() || info.size > maxAssetBytes)
      throw new Error(`Invalid Cloudflare asset or exceeds 25 MiB: ${file} (${info.size} bytes)`);
    bytes += info.size;
    if (info.size > largest.bytes) largest = { file, bytes: info.size };
  }
  return { files: publicFiles.length, bytes, largest };
}

export async function prepareCloudflareStatic(
  target: 'preview' | 'production',
  manifest: DataManifest,
  pages: string[]
) {
  const expected = new Set([
    '404.html',
    'robots.txt',
    'sitemap.xml',
    'licenses/Inter-OFL-1.1.txt',
    'licenses/NotoSansSC-OFL-1.1.txt',
    'licenses/StarRailRes-AGPL-3.0.txt',
    '_app/version.json',
    '_headers',
    '_redirects'
  ]);
  for (const page of pages) {
    expected.add(`${page.slice(1)}index.html`);
    expected.add(`${page.slice(1)}__data.json`);
  }
  for (const chunk of await listFiles(clientRoot, path.join(clientRoot, '_app/immutable'))) {
    if (!/\.(?:js|css|woff2)$/.test(chunk)) throw new Error(`Unexpected client output: ${chunk}`);
    expected.add(chunk);
  }
  for (const [input, metadata] of Object.entries(manifest.artifacts)) {
    if (!input.startsWith('static/generated/')) continue;
    const file = input.slice('static/'.length);
    const location = path.join(buildRoot, file);
    if (!file.split('/').every((part) => /^[\w-]+(?:\.json)?$/.test(part)))
      throw new Error(`Invalid public artifact path: ${file}`);
    const contents = await readFile(location);
    if (
      contents.length !== metadata.bytes ||
      createHash('sha256').update(contents).digest('hex') !== metadata.sha256
    )
      throw new Error(`Public artifact differs from build manifest: ${file}`);
    expected.add(file);
  }
  for (const locale of manifest.publicLocales) {
    for (const id of Object.keys(manifest.locales[locale].enemyOccurrences))
      expected.add(`generated/${locale}/enemy-occurrences/${id}`);
    const search = JSON.parse(
      await readFile(path.join(buildRoot, `generated/${locale}/search.json`), 'utf8')
    ) as { endgameTargets: { id: string }[] };
    for (const { id } of search.endgameTargets)
      expected.add(`generated/${locale}/endgame-occurrences/${id}`);
  }
  const assets = JSON.parse(await readFile(assetManifestPath, 'utf8')) as VisualAssetManifest;
  for (const group of Object.values(assets.urls))
    for (const url of Object.values(group)) {
      if (!isGeneratedAssetUrl(url)) throw new Error(`Invalid visual asset URL: ${url}`);
      expected.add(url.slice(1));
    }

  const headers = [
    '/_app/immutable/*\n  Cache-Control: public, max-age=31536000, immutable',
    '/generated/player/*\n  Cache-Control: public, max-age=31536000, immutable',
    ...manifest.publicLocales.flatMap((locale) =>
      ['enemy-occurrences', 'endgame-occurrences'].map(
        (shards) =>
          `/generated/${locale}/${shards}/*\n  Content-Type: application/json; charset=utf-8`
      )
    ),
    ...(target === 'preview' ? ['/*\n  X-Robots-Tag: noindex'] : [])
  ];
  await writeFile(path.join(buildRoot, '_headers'), `${headers.join('\n\n')}\n`, { flag: 'wx' });
  await writeFile(path.join(buildRoot, '_redirects'), '/api/player /api/player/ 308\n', {
    flag: 'wx'
  });
  const summary = await verifyCloudflareInventory(buildRoot, expected);
  console.log(`[cloudflare:static] ${JSON.stringify(summary)}`);
  return summary;
}
