import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { writeFileAtomically } from '../deployment/write-file.js';
import { assetCoveragePath } from './paths.js';
import type { AssetDemand } from './requirements.js';
import { assetKey, type AssetArchive, type SourceImage } from './source.js';
import { MISSING_IMAGE_UTILITY_KEY } from '../../src/lib/domain/visual-assets.js';

// Independent icon and figure absences reviewed against the 4.8 archive.
// A supplied mapping takes precedence even for these templates.
const unillustratedTemplates = new Set([
  '2002020',
  '2002021',
  '2022051',
  '2032040',
  '2032041',
  '2032042',
  '2032050',
  '2032051',
  '2032052',
  '2032060',
  '2032061',
  '2032062',
  '5013090',
  '8003060',
  '8012140',
  '8012142',
  '8012143',
  '8012145',
  '8012146',
  '8012147',
  '8013141',
  '8013144',
  '8013145'
]);

export interface CoveredAsset {
  demand: AssetDemand;
  image: SourceImage;
}

export interface UncoveredAsset {
  demand: AssetDemand;
  reason: string;
}

export interface AssetCoverage {
  covered: CoveredAsset[];
  excluded: UncoveredAsset[];
  missing: UncoveredAsset[];
}

const normalizeGamePath = (value: string | undefined) => value?.replaceAll('\\', '/');

export function assessAssetCoverage(
  demands: readonly AssetDemand[],
  archive?: AssetArchive
): AssetCoverage {
  const coverage: AssetCoverage = { covered: [], excluded: [], missing: [] };
  for (const demand of demands) {
    const enemy = demand.type === 'enemy-icon' || demand.type === 'enemy-figure';
    const key = assetKey(demand.type, demand.id);
    const id = enemy ? archive?.enemyMappings.get(key) : demand.id;
    if (archive && enemy && !id && unillustratedTemplates.has(demand.id)) {
      coverage.excluded.push({
        demand,
        reason: 'Reviewed absent upstream enemy image for this use'
      });
      continue;
    }
    const image = id ? archive?.files.get(assetKey(demand.type, id)) : undefined;
    if (!image) {
      const reason = !archive
        ? 'HSR-Assets checkout unavailable'
        : enemy
          ? `Missing enemy mapping ${key}`
          : `Missing archive identity ${key}`;
      coverage.missing.push({ demand, reason });
      continue;
    }
    if (
      demand.gamePath &&
      normalizeGamePath(image.gamePath) !== normalizeGamePath(demand.gamePath)
    ) {
      coverage.missing.push({
        demand,
        reason: `Archive binding ${image.gamePath ?? '(absent)'} differs from ${demand.gamePath}`
      });
      continue;
    }
    if (demand.type === 'character-icon' && (image.width !== 128 || image.height !== 128)) {
      coverage.missing.push({
        demand,
        reason: 'AvatarSideIconPath must resolve to a 128×128 image'
      });
      continue;
    }
    if (
      demand.type === 'utility' &&
      demand.id === MISSING_IMAGE_UTILITY_KEY &&
      (image.format !== 'png' || image.width !== 256 || image.height !== 256)
    ) {
      coverage.missing.push({ demand, reason: 'The missing-image utility must be a 256×256 PNG' });
      continue;
    }
    coverage.covered.push({ demand, image });
  }
  return coverage;
}

export async function writeCoverageReport(
  coverage: AssetCoverage,
  sourceCommit?: string,
  file = assetCoveragePath
) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFileAtomically(
    file,
    JSON.stringify(
      {
        sourceCommit,
        covered: coverage.covered.map(({ demand, image }) => ({
          ...demand,
          archiveId: image.id,
          gameDataCommit: image.gameDataCommit,
          releaseVersion: image.releaseVersion
        })),
        excluded: coverage.excluded,
        missing: coverage.missing
      },
      null,
      2
    ) + '\n'
  );
  console.log(
    `[assets:coverage] covered=${coverage.covered.length} excluded=${coverage.excluded.length} missing=${coverage.missing.length}`
  );
}

export function assertAssetCoverage(coverage: AssetCoverage): void {
  if (coverage.missing.length)
    throw new Error(
      `Missing required visual assets (${coverage.missing.length}); see data/audit/asset-coverage.json.\n` +
        coverage.missing
          .slice(0, 10)
          .map(
            ({ demand, reason }) =>
              `  ${assetKey(demand.type, demand.id)} [${demand.use}; ${demand.owners.join(', ')}] ${reason}`
          )
          .join('\n')
    );
}
