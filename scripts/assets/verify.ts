import path from 'node:path';
import { ensureAssets } from './ensure.js';

export async function verifyAssets() {
  const { summary } = await ensureAssets({ verifyOnly: true });
  console.log(`[assets:validation] files=${summary.files} bytes=${summary.bytes}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename))
  await verifyAssets();
