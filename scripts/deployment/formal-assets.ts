import { assertAssetRoot, assetSourceCommit, resolveAssetRoot } from '../assets/paths.js';
import { AssetSourceUnavailable } from '../assets/source.js';
import type { UpstreamLock } from './lock.js';
import { prepareHSRAssets, preparedAssetRoot } from './prepare.js';
import type { CheckoutPreparationResult } from './git.js';

export interface FormalAssetSource {
  root: string;
  commit: string;
  result: CheckoutPreparationResult | 'local';
}

function localAssetSource(root: string, pin: string): FormalAssetSource {
  const commit = assetSourceCommit(assertAssetRoot(root));
  if (commit !== pin)
    throw new AssetSourceUnavailable(
      `HSR-Assets checkout at ${root} is ${commit}; expected ${pin}`
    );
  return { root, commit, result: 'local' };
}

export async function resolveFormalAssetSource(
  lock: UpstreamLock,
  env: NodeJS.ProcessEnv = process.env
): Promise<FormalAssetSource> {
  const configured = env.HSR_ASSET_ROOT?.trim();
  const root = resolveAssetRoot(configured ?? '');
  const pin = lock.hsrAssets.commit;
  if (env.HSR_CI_ASSETS_PREPARED === '1') return localAssetSource(preparedAssetRoot, pin);
  if (configured && root !== preparedAssetRoot) return localAssetSource(root, pin);
  if (!configured && !env.CI && !env.VERCEL) {
    try {
      return localAssetSource(root, pin);
    } catch (error) {
      if (!(error instanceof AssetSourceUnavailable)) throw error;
      console.log(`[upstream] ${error.message}; using repository-local pin`);
    }
  }
  const prepared = await prepareHSRAssets(lock.hsrAssets, env);
  return { root: prepared.directory, commit: pin, result: prepared.result };
}
