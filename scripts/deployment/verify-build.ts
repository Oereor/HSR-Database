import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { siteRoot } from './prepare.js';
import type { DataManifest } from '../../src/lib/domain/types.js';
import { assertEnemyOccurrenceShard } from '../../src/lib/domain/enemy-occurrences.js';
import type { FileSummary } from './telemetry.js';

const GENERATED_NAMESPACES = ['/generated-assets/', '/generated-enemy-assets/'] as const;
const TEXT_EXTENSIONS = new Set(['.html', '.js', '.css', '.json']);

interface BuildPathIndex {
  paths: Set<string>;
  textFiles: string[];
  files: number;
  bytes: number;
}

async function walk(
  directory: string,
  root = directory,
  index: BuildPathIndex = { paths: new Set(), textFiles: [], files: 0, bytes: 0 }
): Promise<BuildPathIndex> {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const file = path.join(directory, entry.name);
    const relative = path.relative(root, file).replaceAll('\\', '/');
    index.paths.add(relative);
    if (entry.isDirectory()) await walk(file, root, index);
    else if (entry.isFile()) {
      index.files += 1;
      index.bytes += (await stat(file)).size;
      if (
        TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase()) ||
        relative.includes('/enemy-occurrences/')
      )
        index.textFiles.push(file);
    }
  }
  return index;
}

function referencedAssetUrls(text: string): string[] {
  const urls = new Set<string>();
  for (const namespace of GENERATED_NAMESPACES) {
    const pattern = new RegExp(`${namespace.replaceAll('/', '\\/')}[^\\s"'<>\\)\\]}]+`, 'g');
    for (const match of text.matchAll(pattern)) urls.add(match[0]);
  }
  return [...urls];
}

export async function verifyBuildAssetClosure(
  buildRoot = path.join(siteRoot, 'build')
): Promise<FileSummary> {
  const index = await walk(buildRoot);
  const missing: string[] = [];
  for (const file of index.textFiles) {
    const text = await readFile(file, 'utf8');
    for (const rawUrl of referencedAssetUrls(text)) {
      if (rawUrl.includes('${') || rawUrl.includes('{')) continue;
      if (rawUrl.includes('\\')) {
        missing.push(`${path.relative(buildRoot, file)} -> ${rawUrl} (反斜杠 URL)`);
        continue;
      }
      let url: string;
      try {
        url = decodeURIComponent(rawUrl)
          .replace(/&(quot|apos|#x27|#39);$/i, '')
          .split(/[?#]/, 1)[0];
      } catch {
        missing.push(`${path.relative(buildRoot, file)} -> ${rawUrl} (URL 编码非法)`);
        continue;
      }
      if (!url.startsWith('/generated-assets/') && !url.startsWith('/generated-enemy-assets/'))
        continue;
      const relative = url.slice(1);
      if (relative.split('/').includes('..')) {
        missing.push(`${path.relative(buildRoot, file)} -> ${rawUrl} (路径越界)`);
        continue;
      }
      if (!index.paths.has(relative))
        missing.push(`${path.relative(buildRoot, file)} -> ${rawUrl}`);
    }
  }
  if (missing.length)
    throw new Error(
      `最终 build 存在 ${missing.length} 个无效视觉资源引用：\n${missing.join('\n')}`
    );
  console.log(
    `最终 build 视觉资源引用闭包验证通过：扫描 ${index.textFiles.length} 个文本文件，索引 ${index.paths.size} 条路径。`
  );
  return { files: index.files, bytes: index.bytes };
}

export async function verifyEnemyOccurrenceOutputs(
  manifest: DataManifest,
  buildRoot = path.join(siteRoot, 'build')
) {
  for (const locale of manifest.publicLocales) {
    const expected = manifest.locales[locale].enemyOccurrences;
    const directory = path.join(buildRoot, 'generated', locale, 'enemy-occurrences');
    const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    if (files.length !== Object.keys(expected).length)
      throw new Error(`Missing or extra enemy occurrence files for ${locale}`);
    for (const id of files) {
      const shard: unknown = JSON.parse(await readFile(path.join(directory, id), 'utf8'));
      assertEnemyOccurrenceShard(shard, locale, id, expected[id] ?? []);
      if (!('revision' in shard) || shard.revision !== manifest.dataRevision)
        throw new Error(`Stale enemy occurrences: ${locale}/${id}`);
    }
  }
}

export async function verifyBuildSmoke(
  rootPagePaths: readonly string[],
  buildRoot = path.join(siteRoot, 'build')
): Promise<void> {
  const entries = new Set([
    '404.html',
    ...rootPagePaths.map((href) => {
      const route = href.replace(/^\//, '').replace(/\/$/, '');
      return path.posix.join(route, 'index.html');
    })
  ]);
  await Promise.all([...entries].map((entry) => readFile(path.join(buildRoot, entry), 'utf8')));
  console.log(`Build output smoke passed: ${[...entries].sort().join(', ')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  await verifyBuildAssetClosure();
  await verifyEnemyOccurrenceOutputs(
    JSON.parse(await readFile(path.join(siteRoot, 'src/lib/generated/manifest.json'), 'utf8'))
  );
}
