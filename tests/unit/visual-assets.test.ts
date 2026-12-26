import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { siteRoot } from '../../scripts/data/paths';
import { assessAssetCoverage, assertAssetCoverage } from '../../scripts/assets/coverage';
import { resolveAssetRoot } from '../../scripts/assets/paths';
import {
  materializeAssetProjection,
  planAssetProjection,
  validateAssetInventory
} from '../../scripts/assets/projection';
import { publishGeneratedAssets } from '../../scripts/assets/publish';
import { demandFingerprint, type AssetDemand } from '../../scripts/assets/requirements';
import { digest, parseAssetArchive, type SourceImage } from '../../scripts/assets/source';
import { resolveVisualAsset } from '../../src/lib/domain/visual-assets';
import { enemyImageMaps } from '../../src/lib/server/enemy-assets';

const created: string[] = [];
afterEach(async () => {
  for (const root of created.splice(0)) await rm(root, { recursive: true, force: true });
});
async function workspace() {
  const parent = path.join(siteRoot, '.upstream');
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(path.join(parent, 'asset-fixture-'));
  created.push(root);
  return root;
}

function declaredImage(
  type: SourceImage['type'],
  id: string,
  relative: string,
  bytes: Buffer,
  format: SourceImage['format']
) {
  return {
    type,
    id,
    path: relative,
    format,
    width: 32,
    height: 32,
    bytes: bytes.length,
    sha256: digest(bytes),
    gameDataCommit: '1'.repeat(40),
    releaseVersion: '4.8.0'
  };
}
const archive = (files: unknown[], enemyMappings: unknown[] = []) =>
  parseAssetArchive(JSON.stringify({ schemaVersion: 1, files, enemyMappings }));
const demand = (
  use: AssetDemand['use'],
  key: string,
  type: AssetDemand['type'],
  id = key
): AssetDemand => ({ use, key, type, id, owners: ['fixture'] });

describe('HSR-Assets consumer', () => {
  it('uses the sibling checkout or an explicitly configured checkout', () => {
    expect(resolveAssetRoot('')).toBe(path.resolve(siteRoot, '../HSR-Assets'));
    expect(resolveAssetRoot('.upstream/HSR-Assets')).toBe(
      path.resolve(siteRoot, '.upstream/HSR-Assets')
    );
  });

  it('rejects unsupported schemas, traversal, duplicate identities, path collisions and dangling mappings', () => {
    const row = declaredImage(
      'enemy-icon',
      '12',
      'assets/fixtures/icon.png',
      Buffer.from('fixture'),
      'png'
    );
    expect(() => parseAssetArchive('{"schemaVersion":2}')).toThrow(/schema/);
    expect(() => archive([{ ...row, path: 'assets/../icon.png' }])).toThrow(/metadata/);
    expect(() => archive([row, row])).toThrow(/duplicate/);
    expect(() =>
      archive([
        row,
        {
          ...row,
          id: '15',
          path: row.path.toUpperCase().replace('ASSETS', 'assets').replace('.PNG', '.png')
        }
      ])
    ).toThrow(/duplicate/);
    expect(() =>
      archive([row], [{ type: 'enemy-figure', templateId: '42', imageId: '12' }])
    ).toThrow(/dangling/);
    const mapping = { type: 'enemy-icon', templateId: '42', imageId: '12' };
    expect(() => archive([row], [mapping, mapping])).toThrow(/duplicate/);
  });

  it('projects selected icons once and preserves WebP bytes under the actual extension', async () => {
    const root = await workspace();
    const source = path.join(root, 'source');
    const output = path.join(root, 'output');
    await mkdir(path.join(source, 'assets'), { recursive: true });
    const pixels = sharp({
      create: { width: 32, height: 32, channels: 4, background: '#12345678' }
    });
    const png = await pixels.clone().png().toBuffer();
    const webp = await pixels.clone().webp().toBuffer();
    const rows = [
      declaredImage('skill-icon', '7', 'assets/actual-skill.png', png, 'png'),
      declaredImage('trace-icon', '7', 'assets/actual-trace.png', png, 'png'),
      declaredImage('ex-eidolon-icon', '7', 'assets/actual-rank.png', png, 'png'),
      declaredImage('character-preview', '42', 'assets/preview.webp', webp, 'webp'),
      declaredImage('character-portrait', '42', 'assets/archive-portrait.png', png, 'png'),
      declaredImage('character-preview', '43', 'assets/unconsumed.webp', webp, 'webp')
    ];
    for (const row of rows.slice(0, -1))
      await writeFile(path.join(source, row.path), row.format === 'webp' ? webp : png);
    const inputs = [
      demand('character-detail', 'skill--7', 'skill-icon', '7'),
      demand('character-detail', 'skill-tree--7', 'trace-icon', '7'),
      demand('character-detail', 'ex-rank--7', 'ex-eidolon-icon', '7'),
      demand('character-preview', '42', 'character-preview'),
      demand('character-portrait', '42', 'character-portrait')
    ];
    const coverage = assessAssetCoverage(inputs, archive(rows));
    assertAssetCoverage(coverage);
    const projection = planAssetProjection(coverage.covered);
    const inventory = await materializeAssetProjection(
      output,
      source,
      coverage.covered,
      projection
    );
    expect((await validateAssetInventory(output, inventory, projection)).files).toBe(3);
    expect(demandFingerprint(inputs)).not.toBe(demandFingerprint(inputs.slice(1)));
    const icons = projection.manifest.urls['character-detail'];
    expect(Object.keys(icons ?? {})).toHaveLength(3);
    expect(new Set(Object.values(icons ?? {})).size).toBe(1);
    const preview = resolveVisualAsset(projection.manifest, 'character-preview', '42');
    expect(preview).toBe('/generated-assets/characters/preview/42.webp');
    expect(await readFile(path.join(output, 'characters/preview/42.webp'))).toEqual(webp);
    expect(resolveVisualAsset(projection.manifest, 'character-preview', '43')).toBeUndefined();
    expect(await sharp(path.join(output, 'characters/portrait/42.webp')).metadata()).toMatchObject({
      format: 'webp',
      width: 32,
      height: 32
    });
    await writeFile(path.join(output, 'characters/preview/42.webp'), Buffer.alloc(webp.length));
    await expect(validateAssetInventory(output, inventory, projection)).rejects.toThrow(/SHA-256/);
    await writeFile(path.join(source, rows[1].path), Buffer.alloc(png.length));
    await expect(
      materializeAssetProjection(path.join(root, 'retry'), source, coverage.covered, projection)
    ).rejects.toThrow(/SHA-256/);
  });

  it('requires and verifies the 256 px missing-image utility without covering other demands', async () => {
    const root = await workspace();
    const source = path.join(root, 'source');
    const output = path.join(root, 'output');
    const fallback = demand('utility', 'missing-image', 'utility');
    const unreviewedEnemy = demand('enemy-figure', '43', 'enemy-figure');
    const reviewedEnemy = demand('enemy-figure', '2002020', 'enemy-figure');
    const png = await sharp({
      create: { width: 256, height: 256, channels: 4, background: '#12345678' }
    })
      .png()
      .toBuffer();
    const row = {
      ...declaredImage('utility', 'missing-image', 'assets/utility/missing-image.png', png, 'png'),
      width: 256,
      height: 256
    };
    const absent = assessAssetCoverage([fallback], archive([]));
    expect(() => assertAssetCoverage(absent)).toThrow(/utility:missing-image/);
    const wrongCanvas = assessAssetCoverage([fallback], archive([{ ...row, height: 64 }]));
    expect(() => assertAssetCoverage(wrongCanvas)).toThrow(/256×256/);
    const coverage = assessAssetCoverage(
      [fallback, unreviewedEnemy, reviewedEnemy],
      archive([row])
    );
    expect(coverage.missing.map(({ demand }) => demand)).toEqual([unreviewedEnemy]);
    expect(coverage.excluded.map(({ demand }) => demand)).toEqual([reviewedEnemy]);
    expect(() => assertAssetCoverage(coverage)).toThrow(/enemy-figure:43/);
    await mkdir(path.dirname(path.join(source, row.path)), { recursive: true });
    await writeFile(path.join(source, row.path), png);
    const projection = planAssetProjection(coverage.covered);
    const inventory = await materializeAssetProjection(
      output,
      source,
      coverage.covered,
      projection
    );
    expect((await validateAssetInventory(output, inventory, projection)).files).toBe(1);
    expect(resolveVisualAsset(projection.manifest, 'utility', 'missing-image')).toBe(
      '/generated-assets/utility/missing-image.png'
    );
    expect(await readFile(path.join(output, 'utility/missing-image.png'))).toEqual(png);
    await writeFile(path.join(source, row.path), Buffer.alloc(png.length));
    await expect(
      materializeAssetProjection(path.join(root, 'retry'), source, coverage.covered, projection)
    ).rejects.toThrow(/SHA-256/);
  });

  it('keeps enemy uses independent, permits reviewed absences and consumes newly supplied mappings', () => {
    const icon = declaredImage('enemy-icon', '12', 'assets/icon.webp', Buffer.from('icon'), 'webp');
    const figure = declaredImage(
      'enemy-figure',
      '13',
      'assets/figure.webp',
      Buffer.from('figure'),
      'webp'
    );
    const inputs = [
      demand('enemy-icon', '42', 'enemy-icon'),
      demand('enemy-figure', '42', 'enemy-figure'),
      demand('enemy-icon', '43', 'enemy-icon'),
      demand('enemy-figure', '43', 'enemy-figure'),
      demand('enemy-icon', '2002020', 'enemy-icon'),
      demand('enemy-figure', '2002020', 'enemy-figure')
    ];
    const coverage = assessAssetCoverage(
      inputs,
      archive(
        [icon, figure],
        [
          { type: 'enemy-icon', templateId: '42', imageId: '12' },
          { type: 'enemy-figure', templateId: '42', imageId: '13' },
          { type: 'enemy-icon', templateId: '43', imageId: '12' },
          { type: 'enemy-icon', templateId: '2002020', imageId: '12' }
        ]
      )
    );
    expect(coverage.excluded.map((row) => row.demand.use)).toEqual(['enemy-figure']);
    expect(coverage.missing.map((row) => row.demand.key)).toEqual(['43']);
    expect(() => assertAssetCoverage(coverage)).toThrow(/enemy-figure:43/);
    const projection = planAssetProjection(coverage.covered);
    const maps = enemyImageMaps(projection.manifest);
    expect(maps.cards.get(42)).toBe('/generated-assets/enemies/icons/Monster_12.webp');
    expect(maps.cards.get(43)).toBe(maps.cards.get(42));
    expect(maps.cards.get(2002020)).toBe(maps.cards.get(42));
    expect(maps.heroes.get(42)).toBe('/generated-assets/enemies/figures/Monster_13.webp');
    expect(maps.heroes.get(43)).toBeUndefined();
    expect(maps.heroes.get(2002020)).toBeUndefined();
  });

  it('fails an avatar binding mismatch even when the archive has the same AvatarID', () => {
    const row = {
      ...declaredImage('character-icon', '42', 'assets/avatar.png', Buffer.from('fixture'), 'png'),
      width: 128,
      height: 128,
      gamePath: 'configured/previous.png'
    };
    const coverage = assessAssetCoverage(
      [{ ...demand('character-icon', '42', 'character-icon'), gamePath: 'configured/current.png' }],
      archive([row])
    );
    expect(coverage.covered).toHaveLength(0);
    expect(coverage.missing[0]?.reason).toContain('configured/current.png');
  });

  it('restores the previous output when publication fails', async () => {
    const root = await workspace();
    const next = path.join(root, '.generated-assets-stage-fixture', 'files');
    const previous = path.join(root, 'published');
    await mkdir(next, { recursive: true });
    await mkdir(previous);
    await writeFile(path.join(next, 'new.png'), 'new');
    await writeFile(path.join(previous, 'old.png'), 'old');
    await expect(
      publishGeneratedAssets(
        next,
        async () => {
          throw new Error('manifest write failed');
        },
        previous
      )
    ).rejects.toThrow('manifest write failed');
    expect(await readFile(path.join(previous, 'old.png'), 'utf8')).toBe('old');
    await expect(rename(path.join(previous, 'new.png'), next)).rejects.toMatchObject({
      code: 'ENOENT'
    });
  });
});
