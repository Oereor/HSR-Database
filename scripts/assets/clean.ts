import { lstat, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { auditRoot } from '../data/paths.js';
import {
  assetCachePath,
  assetManifestPath,
  assertAssetOutputPaths,
  generatedAssetRoot
} from './paths.js';

assertAssetOutputPaths();
await mkdir(auditRoot, { recursive: true });
const lock = path.join(auditRoot, 'assets.lock');
await writeFile(lock, `${process.pid}\n`, { flag: 'wx' });
try {
  const root = await lstat(generatedAssetRoot).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  });
  if (root && !root.isDirectory())
    throw new Error(`Invalid generated asset root: ${generatedAssetRoot}`);
  const entries = await readdir(generatedAssetRoot).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return [];
  });
  for (const entry of entries)
    if (entry !== '.gitkeep')
      await rm(path.join(generatedAssetRoot, entry), { recursive: true, force: true });
  await rm(assetManifestPath, { force: true });
  await rm(assetCachePath, { force: true });
} finally {
  await rm(lock, { force: true });
}
