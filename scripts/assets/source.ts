import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const categories = [
  'character-icon',
  'character-preview',
  'character-portrait',
  'skill-icon',
  'trace-icon',
  'eidolon-icon',
  'eidolon-art',
  'ex-eidolon-icon',
  'ex-eidolon-art',
  'character-property',
  'light-cone-icon',
  'light-cone-preview',
  'light-cone-portrait',
  'relic-set',
  'relic-piece',
  'planar-set',
  'planar-piece',
  'enemy-figure',
  'enemy-icon',
  'player-avatar',
  'material-icon',
  'relic-property',
  'element',
  'path',
  'navigation',
  'branding',
  'utility',
  'endgame-mode'
] as const;
export type AssetCategory = (typeof categories)[number];
export type EnemyAssetCategory = Extract<AssetCategory, 'enemy-icon' | 'enemy-figure'>;
export type ImageFormat = 'png' | 'webp' | 'jpeg';

export interface SourceImage {
  type: AssetCategory;
  id: string;
  path: string;
  format: ImageFormat;
  width: number;
  height: number;
  bytes: number;
  sha256: string;
  releaseVersion: string;
  gameDataCommit: string;
  gamePath?: string;
}

export interface AssetArchive {
  digest: string;
  files: ReadonlyMap<string, SourceImage>;
  enemyMappings: ReadonlyMap<string, string>;
}

export const assetKey = (type: AssetCategory, id: string) => `${type}:${id}`;
export const digest = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
export const fileExtension = (format: ImageFormat) => (format === 'jpeg' ? 'jpg' : format);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
const gameId = (value: unknown): value is string =>
  typeof value === 'string' && /^[1-9]\d*$/.test(value);
const portablePart = (value: string) =>
  /^[A-Za-z0-9_.-]+$/.test(value) &&
  !/[.]$/.test(value) &&
  !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value);

function parseImage(value: unknown): SourceImage {
  if (!isRecord(value)) throw new Error('HSR-Assets manifest: invalid image entry');
  const {
    type,
    id,
    path: relative,
    format,
    width,
    height,
    bytes,
    sha256,
    releaseVersion,
    gameDataCommit,
    gamePath
  } = value;
  const label = `${String(type)}:${String(id)}`;
  if (
    typeof type !== 'string' ||
    !categories.includes(type as AssetCategory) ||
    typeof id !== 'string' ||
    !/^[A-Za-z0-9_-]+$/.test(id) ||
    !portablePart(id) ||
    (format !== 'png' && format !== 'webp' && format !== 'jpeg') ||
    typeof relative !== 'string' ||
    !relative.startsWith('assets/') ||
    !relative.split('/').every(portablePart) ||
    ![fileExtension(format), format].includes(path.posix.extname(relative).slice(1)) ||
    !positive(width) ||
    !positive(height) ||
    !positive(bytes) ||
    typeof sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(sha256) ||
    typeof gameDataCommit !== 'string' ||
    !/^[a-f0-9]{40}$/.test(gameDataCommit) ||
    typeof releaseVersion !== 'string' ||
    !/^\d+\.\d+\.\d+$/.test(releaseVersion) ||
    (gamePath !== undefined && (typeof gamePath !== 'string' || !gamePath.trim()))
  )
    throw new Error(`HSR-Assets manifest: invalid image metadata for ${label}`);

  return {
    type: type as AssetCategory,
    id,
    path: relative,
    format,
    width,
    height,
    bytes,
    sha256,
    releaseVersion,
    gameDataCommit,
    gamePath
  };
}

export function parseAssetArchive(text: string): AssetArchive {
  const value: unknown = JSON.parse(text);
  if (
    !isRecord(value) ||
    value.schemaVersion !== 1 ||
    !Array.isArray(value.files) ||
    !Array.isArray(value.enemyMappings)
  )
    throw new Error('HSR-Assets manifest: unsupported schema');

  const files = new Map<string, SourceImage>();
  const identities = new Set<string>();
  const paths = new Set<string>();
  for (const item of value.files) {
    const image = parseImage(item);
    const key = assetKey(image.type, image.id);
    if (identities.has(key.toLowerCase()) || paths.has(image.path.toLowerCase()))
      throw new Error(`HSR-Assets manifest: duplicate identity or path for ${key}`);
    identities.add(key.toLowerCase());
    paths.add(image.path.toLowerCase());
    files.set(key, image);
  }
  const enemyMappings = new Map<string, string>();
  for (const item of value.enemyMappings) {
    if (
      !isRecord(item) ||
      (item.type !== 'enemy-figure' && item.type !== 'enemy-icon') ||
      !gameId(item.templateId) ||
      !gameId(item.imageId)
    )
      throw new Error('HSR-Assets manifest: invalid enemy mapping');
    const key = assetKey(item.type, item.templateId);
    if (enemyMappings.has(key) || !files.has(assetKey(item.type, item.imageId)))
      throw new Error(`HSR-Assets manifest: duplicate or dangling enemy mapping for ${key}`);
    enemyMappings.set(key, item.imageId);
  }
  return { digest: digest(text), files, enemyMappings };
}

export class AssetSourceUnavailable extends Error {}

export async function readAssetArchive(root: string): Promise<AssetArchive> {
  const manifest = path.join(root, 'manifest.json');
  try {
    const stat = await lstat(manifest);
    if (!stat.isFile()) throw new Error('HSR-Assets manifest must be a regular file');
    return parseAssetArchive(await readFile(manifest, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      throw new AssetSourceUnavailable(`HSR-Assets manifest unavailable at ${manifest}`, {
        cause: error
      });
    throw error;
  }
}

export async function readSourceImage(root: string, image: SourceImage): Promise<Buffer> {
  try {
    const source = path.join(root, image.path);
    const resolved = await realpath(source);
    if (resolved !== path.resolve(source) || !(await lstat(source)).isFile())
      throw new Error('expected a regular file without symlinks');
    const input = await readFile(source);
    if (input.length !== image.bytes || digest(input) !== image.sha256)
      throw new Error('byte length or SHA-256 differs from manifest');
    const { format, width, height, pages } = await sharp(input).metadata();
    if (
      format !== image.format ||
      width !== image.width ||
      height !== image.height ||
      (pages ?? 1) !== 1
    )
      throw new Error('image format or dimensions differ from manifest');
    return input;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      throw new AssetSourceUnavailable(`Missing archive file: ${image.path}`, { cause: error });
    throw new Error(
      `HSR-Assets ${assetKey(image.type, image.id)} (${image.path}): ${(error as Error).message}`,
      { cause: error }
    );
  }
}
