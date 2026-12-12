// Run from the site root. Report to stdout so historical snapshots are never overwritten.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
import { format } from 'prettier';
const require = createRequire(import.meta.url);
const { unflatten } = createRequire(require.resolve('@sveltejs/kit/package.json'))('devalue');
const read = (p) => readFileSync('build/' + p);
const digest = (files) => {
  const h = createHash('sha256');
  for (const file of files) h.update(file);
  return h.digest('hex');
};
const files = readdirSync('build', { recursive: true })
  .sort()
  .filter((f) => statSync('build/' + f).isFile());
const sizes = files.map((f) => statSync('build/' + f).size);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const report = {
  files: files.length,
  bytes: sum(sizes),
  images: digest(files.filter((p) => p.startsWith('generated-enemy-assets/')).map(read))
};
const stats = (xs) => {
  const sorted = xs.toSorted((a, b) => a - b);
  return {
    total: sum(xs),
    percentiles: [0.5, 0.9, 0.95, 0.99, 1].map((q) => sorted[Math.ceil(q * xs.length) - 1])
  };
};
for (const locale of ['zh-CN', 'en']) {
  const lang = locale === 'en' ? 'en/' : '';
  const pub = 'generated/' + locale + '/';
  const searches = files.filter((f) => f.startsWith(pub + 'endgame-occurrences/'));
  const details = files.filter(
    (f) => f.startsWith(lang + 'endgame/') && /\/\d+\/__data\.json$/.test(f)
  );
  const rows = details.map((f) =>
    JSON.stringify(unflatten(JSON.parse(read(f)).nodes.at(-1).data).group.encounters)
  );
  const enemy = (type) =>
    stats(
      files
        .filter(
          (f) => f.startsWith(lang + 'enemies/') && f.endsWith('/' + type) && /\/\d+\//.test(f)
        )
        .map((f) => read(f).length)
    );
  const data = {
    index: digest([read(pub + 'search.json')]),
    searchCount: searches.length,
    shards: digest(searches.map(read)),
    groups: details.length,
    encounters: digest(rows),
    html: enemy('index.html'),
    pageData: enemy('__data.json')
  };
  const dir = pub + 'enemy-occurrences/';
  if (existsSync('build/' + dir)) {
    const ids = readdirSync('build/' + dir).sort();
    const bytes = ids.map((id) => read(dir + id));
    const raw = bytes.map((b) => b.length);
    const records = bytes.flatMap((b) => Object.values(JSON.parse(b).variants));
    const counts = records.map((a) => new Set(a.map((row) => row.kind)));
    data.occurrences = {
      files: ids.length,
      variants: records.length,
      directOnly: counts.filter((s) => !s.has('summoned')).length,
      summonedOnly: counts.filter((s) => !s.has('direct')).length,
      both: counts.filter((s) => s.size === 2).length,
      direct: records.flat().filter((r) => r.kind === 'direct').length,
      summoned: records.flat().filter((r) => r.kind === 'summoned').length,
      largest: ids[raw.indexOf(Math.max(...raw))],
      raw: stats(raw),
      gzip: stats(bytes.map((b) => gzipSync(b, { level: 6 }).length)),
      brotli: stats(
        bytes.map(
          (b) => brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length
        )
      )
    };
  }
  report[locale] = data;
}
process.stdout.write(await format(JSON.stringify(report), { parser: 'json', printWidth: 100 }));
