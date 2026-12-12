import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { rarityFromCode } from '../../src/lib/domain/constants.js';
import { prepareCheckout } from '../deployment/git.js';
import { readUpstreamLock } from '../deployment/lock.js';
import { upstreamRoot, siteRoot } from '../deployment/prepare.js';
import { auditRoot, resolveDataRoot, sourceCommit } from './paths.js';
import { mergeConfigSources, readTable } from './raw.js';
import { discoverSignatures, type Banner } from './signature-banners.js';
import { readSignatures, signatureFile, validateSignatures } from './signatures.js';

const names = [
  'GachaBasicInfo',
  'AvatarConfig',
  'AvatarConfigLD',
  'EquipmentConfig',
  'AvatarEquipRecommend',
  'AvatarEquipRecommendLD'
];
async function sources(prepare: boolean) {
  const pin = (await readUpstreamLock(siteRoot)).turnBasedGameData;
  const root = prepare ? path.join(upstreamRoot, 'SignatureSources') : resolveDataRoot();
  if (prepare)
    await prepareCheckout(
      root,
      pin,
      names.map((n) => 'ExcelOutput/' + n + '.json'),
      upstreamRoot
    );
  if (sourceCommit(root) !== pin.commit)
    throw new Error('Signature source does not match upstream.lock.json');
  const [banners, regular, ld, equipment, recommend, extra] = await Promise.all(
    names.map((n) => readTable(root, n))
  );
  const merged = (
    table: string,
    base: Record<string, unknown>[],
    ldRows: Record<string, unknown>[]
  ) =>
    mergeConfigSources(
      table,
      [
        { name: table, rows: base },
        { name: table + 'LD', rows: ldRows }
      ],
      (row) => String(row.AvatarID)
    );
  const entities = (rows: Record<string, unknown>[], key: string) =>
    new Map(
      rows.map((row) => {
        const id = String(row[key]);
        return [
          id,
          {
            id,
            rarity: rarityFromCode(String(row.Rarity)) ?? 0,
            pathCode: String(row.AvatarBaseType ?? '')
          }
        ];
      })
    );
  return {
    banners: banners as unknown as Banner[],
    avatars: entities(merged('AvatarConfig', regular, ld), 'AvatarID'),
    cones: entities(equipment, 'EquipmentID'),
    recommendations: new Map(
      merged('AvatarEquipRecommend', recommend, extra).map((r) => [
        String(r.AvatarID),
        String((r.EquipmentList as number[])?.[0] ?? '')
      ])
    )
  };
}

async function main() {
  const update = process.argv[2] === 'update';
  const prepare = update && process.argv.includes('--prepare');
  const { profile, index } = await readSignatures();
  let input;
  try {
    input = await sources(prepare);
  } catch (error) {
    if (!prepare) throw error;
    await report([], ['Signature sources unavailable. Profile unchanged. ' + String(error)]);
    return;
  }
  validateSignatures(index, [...input.avatars.values()], [...input.cones.values()]);
  const result = discoverSignatures(profile, input);
  if (update && result.added.length)
    await writeFile(signatureFile, JSON.stringify(result.profile, null, 2) + '\n');
  if (prepare) await report(result.added, result.warnings);
  else
    console.log(
      JSON.stringify(
        {
          added: result.added,
          warnings: result.warnings,
          relations: (['standard', 'limited'] as const).flatMap((source) =>
            Object.entries(result.profile[source]).map(([avatar, cone]) => ({
              source,
              avatar,
              cone,
              pools: result.pools.get(avatar + '/' + cone) ?? [],
              first: input.recommendations.get(avatar)
            }))
          )
        },
        null,
        2
      )
    );
}

async function report(added: string[], warnings: string[]) {
  await mkdir(auditRoot, { recursive: true });
  await writeFile(
    path.join(auditRoot, 'signature-update.json'),
    JSON.stringify({ added, warnings })
  );
  console.log({ added, warnings });
}
await main();
