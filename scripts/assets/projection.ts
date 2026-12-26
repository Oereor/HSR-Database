import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  GENERATED_ASSET_PREFIX,
  MISSING_IMAGE_UTILITY_KEY,
  VISUAL_ASSET_SCHEMA_VERSION,
  isGeneratedAssetUrl,
  type VisualAssetManifest,
  type VisualAssetUse
} from '../../src/lib/domain/visual-assets.js';
import type { CoveredAsset } from './coverage.js';
import { createBoundedPoolState, runBoundedPool, throwBoundedPoolFailures } from './pool.js';
import {
  digest,
  fileExtension,
  readSourceImage,
  type SourceImage,
  type ImageFormat
} from './source.js';

// Increment when an existing image recipe changes.
const RECIPE_VERSION = 1;
export const projectionVersion = `${VISUAL_ASSET_SCHEMA_VERSION}:${RECIPE_VERSION}:${sharp.versions.sharp}:${sharp.versions.vips}`;
sharp.cache(false);

type Recipe = 'copy' | 'portrait' | 'small' | 'medium' | 'large' | 'navigation' | 'endgame';
const rules = {
  'character-icon': ['characters/icons', 'copy'],
  'character-preview': ['characters/preview', 'copy'],
  'character-portrait': ['characters/portrait', 'portrait'],
  'character-detail': ['character-details/icons', 'small'],
  'material-icon': ['materials/icons', 'medium'],
  'player-avatar': ['player-avatars', 'medium'],
  'light-cone-preview': ['light-cones/preview', 'copy'],
  'light-cone-portrait': ['light-cones/portrait', 'portrait'],
  'relic-set': ['relics/icons', 'medium'],
  'relic-piece': ['relics/pieces', 'medium'],
  'relic-property': ['relic-properties', 'medium'],
  element: ['elements', 'small'],
  path: ['paths', 'small'],
  'path-large': ['paths/large', 'large'],
  navigation: ['navigation', 'navigation'],
  branding: ['branding', 'medium'],
  utility: ['utility', 'small'],
  'endgame-mode': ['endgame/modes', 'endgame'],
  'enemy-icon': ['enemies/icons', 'copy'],
  'enemy-figure': ['enemies/figures', 'copy']
} as const satisfies Record<VisualAssetUse, readonly [string, Recipe]>;
const sizes = { small: 64, medium: 128, large: 512, navigation: 64, endgame: 128 };
const transparent = { r: 0, g: 0, b: 0, alpha: 0 };
const isMissingImage = ({ use, key }: CoveredAsset['demand']) =>
  use === 'utility' && key === MISSING_IMAGE_UTILITY_KEY;

interface OutputImage {
  relativePath: string;
  format: ImageFormat;
  recipe: Recipe;
  source: SourceImage;
}

interface OutputFile {
  bytes: number;
  sha256: string;
}

export type AssetInventory = Record<string, OutputFile>;

export interface AssetProjection {
  manifest: VisualAssetManifest;
  output: OutputImage[];
}

function outputImage({ demand, image }: CoveredAsset): OutputImage {
  const [directory, required] = rules[demand.use];
  let recipe: Recipe = isMissingImage(demand) ? 'copy' : required;
  if (
    required === 'portrait' &&
    image.format === 'webp' &&
    Math.max(image.width, image.height) <= 960
  )
    recipe = 'copy';
  if (
    (required === 'small' || required === 'medium' || required === 'large') &&
    image.format === 'png' &&
    image.width === sizes[required] &&
    image.height === sizes[required]
  )
    recipe = 'copy';
  const format = recipe === 'copy' ? image.format : recipe === 'portrait' ? 'webp' : 'png';
  const name =
    demand.use === 'character-detail'
      ? demand.key
      : demand.use === 'enemy-icon' || demand.use === 'enemy-figure'
        ? `Monster_${image.id}`
        : demand.key;
  return {
    relativePath: `${directory}/${name}.${fileExtension(format)}`,
    format,
    recipe,
    source: image
  };
}

export function planAssetProjection(covered: readonly CoveredAsset[]): AssetProjection {
  const manifest: VisualAssetManifest = { schemaVersion: VISUAL_ASSET_SCHEMA_VERSION, urls: {} };
  const groups = new Map<string, OutputImage>();
  const paths = new Set<string>();
  for (const entry of covered) {
    const candidate = outputImage(entry);
    // The Player API exposes a stable, ID-addressed PNG for each player avatar.
    const scope =
      entry.demand.use === 'player-avatar' || isMissingImage(entry.demand)
        ? candidate.relativePath
        : entry.demand.use === 'enemy-icon' || entry.demand.use === 'enemy-figure'
          ? entry.demand.use
          : '';
    const identity = `${candidate.source.sha256}:${candidate.recipe}:${scope}`;
    const output = groups.get(identity) ?? candidate;
    if (!groups.has(identity)) {
      if (paths.has(candidate.relativePath.toLowerCase()))
        throw new Error(`Asset output path collision: ${candidate.relativePath}`);
      paths.add(candidate.relativePath.toLowerCase());
      groups.set(identity, candidate);
    }
    const url = GENERATED_ASSET_PREFIX + output.relativePath;
    if (!isGeneratedAssetUrl(url)) throw new Error(`Invalid generated asset URL: ${url}`);
    (manifest.urls[entry.demand.use] ??= {})[entry.demand.key] = url;
  }
  return { manifest, output: [...groups.values()] };
}

async function renderImage(input: Buffer, recipe: Recipe): Promise<Buffer> {
  if (recipe === 'copy') return input;
  const pipeline = sharp(input);
  if (recipe === 'portrait')
    return pipeline
      .resize({ width: 960, height: 960, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84, alphaQuality: 100 })
      .toBuffer();
  if (recipe === 'navigation' || recipe === 'endgame') pipeline.trim({ background: transparent });
  const size = sizes[recipe];
  return pipeline.resize(size, size, { fit: 'contain', background: transparent }).png().toBuffer();
}

export async function validateArchiveImages(
  sourceRoot: string,
  covered: readonly CoveredAsset[],
  consume?: (image: SourceImage, input: Buffer) => Promise<void>
) {
  const images = new Map(covered.map(({ image }) => [image.path, image]));
  const state = createBoundedPoolState();
  await runBoundedPool(
    [...images.values()],
    2,
    async (image) => {
      const input = await readSourceImage(sourceRoot, image);
      await consume?.(image, input);
    },
    state
  );
  throwBoundedPoolFailures(state);
}

export async function materializeAssetProjection(
  root: string,
  sourceRoot: string | undefined,
  covered: readonly CoveredAsset[],
  projection: AssetProjection
): Promise<AssetInventory> {
  const inventory: AssetInventory = {};
  if (!sourceRoot) return inventory;
  const bySource = Map.groupBy(projection.output, (entry) => entry.source.path);
  await Promise.all(
    [...new Set(projection.output.map((entry) => path.dirname(entry.relativePath)))].map(
      (directory) => mkdir(path.join(root, directory), { recursive: true })
    )
  );
  await validateArchiveImages(sourceRoot, covered, async (image, input) => {
    for (const entry of bySource.get(image.path) ?? []) {
      const output = await renderImage(input, entry.recipe);
      await writeFile(path.join(root, entry.relativePath), output, { flag: 'wx' });
      inventory[entry.relativePath] = { bytes: output.length, sha256: digest(output) };
    }
  });
  return inventory;
}

export async function validateAssetInventory(
  root: string,
  inventory: AssetInventory,
  projection: AssetProjection
) {
  const expected = new Map(projection.output.map((entry) => [entry.relativePath, entry]));
  if (Object.keys(inventory).length !== expected.size)
    throw new Error('Asset inventory count mismatch');
  const actual: string[] = [];
  async function walk(relative: string): Promise<void> {
    for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
      const name = path.posix.join(relative, entry.name);
      if (name === '.gitkeep' && entry.isFile()) continue;
      if (entry.isDirectory()) await walk(name);
      else if (entry.isFile()) actual.push(name);
      else throw new Error(`Unexpected generated asset entry: ${name}`);
    }
  }
  await walk('');
  if (actual.length !== expected.size) throw new Error('Generated asset file count mismatch');
  let bytes = 0;
  const state = createBoundedPoolState();
  await runBoundedPool(
    actual,
    2,
    async (name) => {
      const entry = expected.get(name);
      const expectedFile = inventory[name];
      if (!entry || !expectedFile) throw new Error(`Unexpected generated asset: ${name}`);
      const output = await readFile(path.join(root, name));
      if (output.length !== expectedFile.bytes || digest(output) !== expectedFile.sha256)
        throw new Error(`Generated asset size or SHA-256 mismatch: ${name}`);
      const { format, width, height } = await sharp(output).metadata();
      const { recipe, source } = entry;
      if (
        format !== entry.format ||
        !width ||
        !height ||
        (recipe === 'copy' && (width !== source.width || height !== source.height)) ||
        (recipe === 'portrait' && Math.max(width, height) > 960) ||
        (recipe !== 'copy' &&
          recipe !== 'portrait' &&
          (width !== sizes[recipe] || height !== sizes[recipe]))
      )
        throw new Error(`Generated asset format or dimensions mismatch: ${name}`);
      bytes += output.length;
    },
    state
  );
  throwBoundedPoolFailures(state);
  return { files: actual.length, bytes };
}
