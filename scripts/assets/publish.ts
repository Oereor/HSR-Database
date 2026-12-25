import { rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { assertAssetOutputPaths, generatedAssetRoot } from './paths.js';

export class AssetRecoveryError extends AggregateError {}

export async function publishGeneratedAssets(
  stage: string,
  writeManifest: () => Promise<void>,
  destination = generatedAssetRoot
) {
  if (destination === generatedAssetRoot) assertAssetOutputPaths();
  if (
    !path.basename(path.dirname(stage)).startsWith('.generated-assets-stage-') ||
    path.basename(stage) !== 'files'
  )
    throw new Error(`Invalid generated asset staging directory: ${stage}`);
  const backup = path.join(path.dirname(stage), 'previous');
  let backedUp = false;
  let published = false;
  try {
    try {
      await rename(destination, backup);
      backedUp = true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    await rename(stage, destination);
    published = true;
    await writeManifest();
  } catch (error) {
    try {
      if (published)
        await rm(destination, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
      if (backedUp) await rename(backup, destination);
    } catch (rollback) {
      throw new AssetRecoveryError(
        [error, rollback],
        `Asset rollback failed; recover the previous tree at ${backup}`
      );
    }
    throw error;
  }
}
