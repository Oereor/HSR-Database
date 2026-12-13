// Run from the repository root against the current production build.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import { format } from 'prettier';
const require = createRequire(import.meta.url);
const { unflatten } = createRequire(require.resolve('@sveltejs/kit/package.json'))('devalue');
function size(bytes) {
  return [
    bytes.length,
    gzipSync(bytes, { level: 6 }).length,
    brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length
  ];
}
const report = {};
for (const locale of ['zh-CN', 'en']) {
  const read = (path) => readFileSync('build/' + (locale === 'en' ? 'en/' : '') + path);
  const pages = {};
  for (const route of ['search', 'endgame', 'enemies/8002010', 'enemies/1002013']) {
    const data = read(route + '/__data.json');
    const { encounterMetadata } = unflatten(JSON.parse(data).nodes.at(-1).data);
    pages[route] = {
      html: size(read(route + '/index.html')),
      data: size(data),
      ...(encounterMetadata
        ? { metadata: size(Buffer.from(JSON.stringify(encounterMetadata))) }
        : {})
    };
  }
  const files = {};
  for (const resource of ['search.json', 'endgame-occurrences', 'enemy-occurrences']) {
    const path = 'build/generated/' + locale + '/' + resource;
    const names = resource.endsWith('.json') ? [''] : readdirSync(path).sort();
    const hash = createHash('sha256'),
      stable = createHash('sha256');
    let total = 0;
    for (const name of names) {
      const bytes = readFileSync(name ? path + '/' + name : path);
      total += bytes.length;
      hash.update(bytes);
      if (resource === 'enemy-occurrences') {
        const shard = JSON.parse(bytes);
        delete shard.revision;
        for (const [key, group] of Object.entries(shard.encounters))
          if (key.startsWith('as:'))
            for (const encounter of Object.values(group)) delete encounter.label;
        stable.update(JSON.stringify(shard));
      }
    }
    files[resource] = {
      count: names.length,
      total,
      sha256: hash.digest('hex'),
      ...(resource === 'enemy-occurrences'
        ? { withoutRevisionAndAsLabels: stable.digest('hex') }
        : {})
    };
  }
  report[locale] = { pages, files };
}
process.stdout.write(await format(JSON.stringify(report), { parser: 'json', printWidth: 100 }));
