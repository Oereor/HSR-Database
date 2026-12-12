import { it, expect } from 'vitest';
import { discoverSignatures, type Banner } from '../../scripts/data/signature-banners';
import {
  readSignatures,
  signatureIndex,
  validateSignatures,
  type SignatureProfile
} from '../../scripts/data/signatures';

const empty: SignatureProfile = { schemaVersion: 1, standard: {}, limited: {} };
const entities = (...ids: string[]) =>
  new Map(ids.map((id) => [id, { id, pathCode: 'A', rarity: 5 }]));
function pair(id = 2001, a = '1', e = '11', prefix = ''): Banner[] {
  const type = prefix === 'Collaboration' ? prefix : '';
  return [
    {
      GachaID: id,
      GachaType: type + 'AvatarUp',
      PrefabPath: `UI/123/${prefix}AvatarGacha_${a}.prefab`
    },
    {
      GachaID: id + 1000,
      GachaType: type + 'WeaponUp',
      PrefabPath: `UI/123/${prefix}LightConeGacha_${e}.prefab`
    }
  ];
}
function input(...banners: Banner[]) {
  return {
    banners,
    avatars: entities('1', '2', '3'),
    cones: entities('11', '12', '13', '14'),
    recommendations: new Map([
      ['1', '11'],
      ['2', '12'],
      ['3', '13']
    ])
  };
}
it('merges approved permanent signatures with reruns, sub and collaboration pools once', async () => {
  const { profile } = await readSignatures();
  expect(profile.standard).toEqual({
    1003: '23000',
    1004: '23004',
    1101: '23003',
    1104: '23005',
    1107: '23002',
    1209: '23012',
    1211: '23013'
  });
  const source = input(
    ...pair(),
    ...pair(2010, '1', '11', 'Sub'),
    ...pair(5001, '2', '12', 'Collaboration')
  );
  const result = discoverSignatures({ ...empty, standard: { 3: '13' } }, source);
  expect(result.added).toEqual(['1/11', '2/12']);
  expect(result.pools.get('1/11')).toEqual([2001, 2010]);
  expect(result.warnings).toEqual([]);
  expect(signatureIndex(result.profile).has('14')).toBe(false);
  expect(discoverSignatures(result.profile, source).added).toEqual([]);
  source.banners = [];
  source.recommendations.set('1', '14');
  const later = discoverSignatures(result.profile, source);
  expect(later.profile).toEqual(result.profile);
  expect(later.warnings.join()).toContain('first=14');
});
it('rejects missing, malformed, mismatched, duplicate and orphan pools', () => {
  const [a, e] = pair();
  for (const rows of [
    [a],
    [e],
    [a, e, e],
    [a, { ...e, GachaType: 'CollaborationWeaponUp' }],
    [a, { ...e, PrefabPath: 'UI/11/otherGacha_11.prefab' }],
    [{ ...a, PrefabPath: 'AvatarGacha_1.prefab.bak' }, e],
    pair(2001, '9'),
    pair(2001, '1', '99')
  ]) {
    const result = discoverSignatures(empty, input(...rows));
    expect(result.added).toEqual([]);
    expect(result.warnings.join()).toContain('GachaID=2001/3001');
  }
});
it('isolates all conflicts in both directions and preserves saved pairs', () => {
  const rows = [
    ...pair(),
    ...pair(2002, '1', '12'),
    ...pair(2003, '2', '12'),
    ...pair(2004, '3', '13')
  ];
  for (const banners of [rows, [...rows].reverse()]) {
    const result = discoverSignatures(empty, input(...banners));
    expect(result.added).toEqual(['3/13']);
    expect(result.warnings.filter((w) => w.includes('conflicting'))).toHaveLength(3);
  }
  const saved = { ...empty, standard: { 1: '11' }, limited: { 2: '12' } };
  expect(discoverSignatures(saved, input(...pair(2001, '1', '12'))).profile).toEqual(saved);
  expect(() => signatureIndex({ ...saved, limited: { 2: '11' } })).toThrow();
  expect(() => signatureIndex({ ...saved, limited: { 1: '12' } })).toThrow();
});
it('requires real five-star entities on the same path for discovery and publication', () => {
  for (const change of [{ rarity: 4 }, { pathCode: 'B' }]) {
    const source = input(...pair());
    Object.assign(source.cones.get('11')!, change);
    expect(discoverSignatures(empty, source).added).toEqual([]);
    expect(() =>
      validateSignatures(
        new Map([['11', '1']]),
        [...source.avatars.values()],
        [...source.cones.values()]
      )
    ).toThrow();
  }
});
