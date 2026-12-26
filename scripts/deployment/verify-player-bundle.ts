import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const [metaPath, bundlePath] = process.argv.slice(2);
assert.ok(metaPath && bundlePath, 'Pass the Wrangler metafile and bundled player.js');
const knownInputs = [
  'src/lib/player/enka/errors.ts',
  'src/lib/player/transport.ts',
  'workers/player-proxy.ts',
  'workers/player.ts'
];
const metafile = JSON.parse(await readFile(metaPath, 'utf8')) as {
  inputs: Record<string, { imports: Array<{ external?: boolean; path: string }> }>;
};
const inputs = Object.keys(metafile.inputs)
  .map((file) => file.replaceAll('\\', '/'))
  .sort();
assert.deepEqual(inputs, knownInputs, 'Unexpected Player proxy build inputs');
for (const { imports } of Object.values(metafile.inputs))
  assert.ok(imports.every(({ external, path }) => !external || path === '<runtime>'));
const bytes = await readFile(bundlePath);
console.log(JSON.stringify({ inputs, bytes: bytes.length, gzipBytes: gzipSync(bytes).length }));
