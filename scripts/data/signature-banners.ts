import {
  signatureIndex,
  signatureIssue,
  type SignatureEntity,
  type SignatureProfile
} from './signatures.js';

export interface Banner {
  GachaID: number;
  GachaType: string;
  PrefabPath: string;
}
export interface BannerSources {
  banners: Banner[];
  avatars: Map<string, SignatureEntity>;
  cones: Map<string, SignatureEntity>;
  recommendations: Map<string, string>;
}
const types = new Map([
  ['AvatarUp', 'WeaponUp'],
  ['CollaborationAvatarUp', 'CollaborationWeaponUp']
]);
function entity(row: Banner) {
  if (typeof row.PrefabPath !== 'string' || typeof row.GachaType !== 'string') return;
  const file = row.PrefabPath.split('/').at(-1) ?? '';
  const match = /^(Sub|Collaboration)?(Avatar|LightCone)Gacha_([1-9]\d*)\.prefab$/.exec(file);
  if (
    !match ||
    (match[1] === 'Collaboration') !== row.GachaType.startsWith('Collaboration') ||
    (match[2] === 'Avatar') !== types.has(row.GachaType)
  )
    return;
  return match[3];
}

export function discoverSignatures(
  profile: SignatureProfile,
  { banners, avatars, cones, recommendations }: BannerSources
) {
  const index = signatureIndex(profile);
  const limited = { ...profile.limited };
  const warnings: string[] = [],
    added: string[] = [];
  const rows = new Map<number, Banner>();
  const duplicates = new Set<number>();
  for (const row of banners) {
    if (rows.has(row.GachaID)) duplicates.add(row.GachaID);
    rows.set(row.GachaID, row);
  }
  const pools = new Map<string, number[]>();

  const conflicts = new Set<string>();
  const owners = new Map<string, string>();
  function claim(key: string, value: string) {
    const previous = owners.get(key);
    if (previous && previous !== value) conflicts.add(key);
    owners.set(key, value);
  }
  for (const [id, avatar] of index) {
    claim('a' + avatar, id);
    claim('e' + id, avatar);
  }
  const ids = new Set<number>();
  for (const row of banners) {
    if (types.has(row.GachaType)) ids.add(row.GachaID);
    if ([...types.values()].includes(row.GachaType)) ids.add(row.GachaID - 1000);
  }
  for (const id of ids) {
    const a = rows.get(id),
      e = rows.get(id + 1000);
    const avatar = a && entity(a),
      cone = e && entity(e);
    const context = `GachaBasicInfo GachaID=${id}/${id + 1000} AvatarID=${avatar ?? '?'} EquipmentID=${cone ?? '?'}`;
    if (
      !Number.isSafeInteger(id) ||
      !a ||
      !e ||
      duplicates.has(id) ||
      duplicates.has(id + 1000) ||
      !types.has(a.GachaType) ||
      types.get(a.GachaType) !== e.GachaType
    ) {
      warnings.push(context + ' missing, duplicate or wrong GachaType');
      continue;
    }
    if (!avatar || !cone) {
      warnings.push(context + ' invalid PrefabPath');
      continue;
    }
    const issue = signatureIssue(avatars.get(avatar), cones.get(cone));
    if (issue) {
      warnings.push(context + ' ' + issue);
      continue;
    }
    const key = avatar + '/' + cone;
    pools.set(key, [...(pools.get(key) ?? []), id]);

    claim('a' + avatar, cone);
    claim('e' + cone, avatar);
  }
  for (const [key, ids] of pools) {
    const [avatar, cone] = key.split('/');
    const context = `GachaBasicInfo GachaID=${ids
      .map((id) => id + '/' + (id + 1000))
      .join(',')} AvatarID=${avatar} EquipmentID=${cone}`;
    if (conflicts.has('a' + avatar) || conflicts.has('e' + cone)) {
      warnings.push(context + ' conflicting signature');
      continue;
    }
    if (index.has(cone)) continue;
    limited[avatar] = cone;
    added.push(key);
  }
  const next = { ...profile, limited };
  for (const [cone, avatar] of signatureIndex(next)) {
    const key = avatar + '/' + cone;
    const context = `AvatarID=${avatar} EquipmentID=${cone} GachaID=${pools.get(key)?.join(',') ?? '-'}`;
    if (limited[avatar] && !pools.has(key))
      warnings.push('GachaBasicInfo missing historical pair ' + context);
    if (recommendations.get(avatar) !== cone)
      warnings.push(
        'AvatarEquipRecommend/LD first=' + (recommendations.get(avatar) ?? '?') + ' ' + context
      );
  }
  return { profile: next, pools, added, warnings };
}
