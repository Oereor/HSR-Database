import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rarityFromCode } from '../../src/lib/domain/constants.js';
import { prepareCheckout } from '../deployment/git.js';
import { readUpstreamLock, type UpstreamPin } from '../deployment/lock.js';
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
async function sources(root: string, pin: UpstreamPin) {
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

export async function refreshSignatureInputs(
  pin: UpstreamPin,
  dataRoot: string,
  allowCheckout: boolean
) {
  const { profile, index } = await readSignatures();
  const paths = names.map((name) => 'ExcelOutput/' + name + '.json');
  let root = dataRoot;
  for (const file of paths) {
    try {
      await access(path.join(dataRoot, file));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      if (!allowCheckout) {
        return {
          profile,
          added: [],
          warnings: ['Signature sources unavailable. Profile unchanged. Missing ' + file],
          complete: false as const
        };
      }
      root = path.join(upstreamRoot, 'SignatureSources');
      try {
        await prepareCheckout(root, pin, paths, upstreamRoot);
      } catch (error) {
        return {
          profile,
          added: [],
          warnings: ['Signature sources unavailable. Profile unchanged. ' + String(error)],
          complete: false as const
        };
      }
      break;
    }
  }
  const input = await sources(root, pin);
  validateSignatures(index, [...input.avatars.values()], [...input.cones.values()]);
  return {
    ...discoverSignatures(profile, input),
    complete: true as const,
    recommendations: input.recommendations
  };
}

async function main() {
  const update = process.argv[2] === 'update';
  const prepare = update && process.argv.includes('--prepare');
  const pin = (await readUpstreamLock(siteRoot)).turnBasedGameData;
  const result = await refreshSignatureInputs(
    pin,
    prepare ? path.join(upstreamRoot, 'TurnBasedGameData') : resolveDataRoot(),
    prepare
  );
  if (!result.complete) {
    if (!prepare) throw new Error(result.warnings.join('\n'));
    await report(result.added, result.warnings);
    return;
  }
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
              first: result.recommendations.get(avatar)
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
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main();
