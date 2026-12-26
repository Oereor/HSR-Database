import path from 'node:path';
import { TURN_BASED_DEPLOYMENT_PATHS } from '../data/source-requirements.js';
import { bakedTableSourcePaths } from '../data/raw.js';
import { readUpstreamLock, type UpstreamLock, type UpstreamPin } from './lock.js';
import { prepareCheckout, type CheckoutPreparationResult } from './git.js';
import { withAssetGit } from './asset-auth.js';

export const siteRoot = path.resolve(import.meta.dirname, '..', '..');
export const resolveUpstreamRoot = (root: string): string => path.resolve(root, '.upstream');
export const upstreamRoot = resolveUpstreamRoot(siteRoot);
export const preparedAssetRoot = path.join(upstreamRoot, 'HSR-Assets');

export interface PreparedUpstream {
  directory: string;
  result: CheckoutPreparationResult;
}

export async function prepareTurnBasedGameData(
  lock: Pick<UpstreamLock, 'turnBasedGameData'>
): Promise<PreparedUpstream> {
  const directory = path.join(upstreamRoot, 'TurnBasedGameData');
  console.log(`[upstream] TurnBasedGameData @ ${lock.turnBasedGameData.commit}`);
  const result = await prepareCheckout(
    directory,
    lock.turnBasedGameData,
    TURN_BASED_DEPLOYMENT_PATHS,
    upstreamRoot,
    undefined,
    bakedTableSourcePaths
  );
  return { directory, result };
}

export async function prepareHSRAssets(
  pin: UpstreamPin,
  env = process.env,
  directory = preparedAssetRoot
): Promise<PreparedUpstream> {
  console.log(`[upstream] ${path.basename(directory)} @ ${pin.commit}`);
  const result = await withAssetGit(upstreamRoot, pin.repository, env, (git) =>
    prepareCheckout(directory, pin, ['manifest.json', 'assets/'], upstreamRoot, git)
  );
  return { directory, result };
}

export async function loadDeploymentLock(): Promise<UpstreamLock> {
  console.log('[upstream] loading lock');
  return readUpstreamLock(siteRoot);
}
