import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { assertInsideSite, auditRoot, siteRoot } from '../data/paths.js';
import { buildEnvironment } from '../deployment/asset-env.js';
import { AssetSourceUnavailable } from './source.js';

export const assetManifestRoot = path.join(siteRoot, 'src', 'lib', 'generated-assets');
export const assetManifestPath = path.join(assetManifestRoot, 'manifest.json');
export const generatedAssetRoot = path.join(siteRoot, 'static', 'generated-assets');
export const assetCachePath = path.join(auditRoot, 'asset-cache.json');
export const assetCoveragePath = path.join(auditRoot, 'asset-coverage.json');

export function resolveAssetRoot(value = process.env.HSR_ASSET_ROOT): string {
  return path.resolve(siteRoot, value?.trim() || '../HSR-Assets');
}

export function assertAssetRoot(root: string): string {
  if (!existsSync(path.join(root, '.git')))
    throw new AssetSourceUnavailable(
      `HSR-Assets checkout unavailable at ${root}; set HSR_ASSET_ROOT`
    );
  return root;
}

export function assetSourceCommit(root: string): string {
  const commit = execFileSync(
    'git',
    [
      '-c',
      `safe.directory=${root.replaceAll('\\', '/')}`,
      '-C',
      root,
      'rev-parse',
      '--verify',
      'HEAD^{commit}'
    ],
    { encoding: 'utf8', windowsHide: true, env: buildEnvironment() }
  ).trim();
  if (!/^[a-f\d]{40}$/.test(commit)) throw new Error('HSR-Assets checkout has an invalid HEAD');
  return commit;
}

export function assertPinnedAssetManifest(root: string): void {
  const git = (args: string[]) =>
    execFileSync(
      'git',
      ['-c', `safe.directory=${root.replaceAll('\\', '/')}`, '-C', root, ...args],
      { encoding: 'utf8', windowsHide: true, env: buildEnvironment() }
    ).trim();
  if (
    git(['rev-parse', 'HEAD:manifest.json']) !==
    git(['hash-object', '--no-filters', 'manifest.json'])
  )
    throw new Error('HSR-Assets manifest differs from the pinned Git tree');
}

export function assertAssetOutputPaths(): void {
  for (const output of [assetManifestRoot, generatedAssetRoot, assetCachePath, assetCoveragePath])
    assertInsideSite(output);
}
