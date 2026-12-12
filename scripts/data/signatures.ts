import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { siteRoot } from './paths.js';
import { parseRawJson } from './raw.js';

export const signatureFile = path.join(siteRoot, 'data/signature-light-cones/profile.json');
export interface SignatureProfile {
  schemaVersion: 1;
  // Maintainer-confirmed permanent pairs. Banner discovery only appends to limited.
  standard: Record<string, string>;
  limited: Record<string, string>;
}
export type SignatureEntity = { id: string; rarity: number; pathCode: string };

export function signatureIndex(profile: SignatureProfile) {
  if (profile.schemaVersion !== 1) throw new Error('Unsupported signature profile');
  const index = new Map<string, string>();
  const avatars = new Set<string>();
  for (const source of ['standard', 'limited'] as const) {
    const pairs = profile[source];
    if (!pairs || typeof pairs !== 'object' || Array.isArray(pairs))
      throw new Error('Invalid signature group ' + source);
    for (const [avatar, equipment] of Object.entries(pairs)) {
      if (
        !/^[1-9]\d*$/.test(avatar) ||
        typeof equipment !== 'string' ||
        !/^[1-9]\d*$/.test(equipment) ||
        avatars.has(avatar) ||
        index.has(equipment)
      )
        throw new Error(
          `Invalid or conflicting signature ${source} AvatarID=${avatar} EquipmentID=${equipment}`
        );
      avatars.add(avatar);
      index.set(equipment, avatar);
    }
  }
  return index;
}

export async function readSignatures(file = signatureFile) {
  const bytes = await readFile(file);
  const profile = parseRawJson<SignatureProfile>(bytes.toString());
  return {
    profile,
    index: signatureIndex(profile),
    metadata: {
      schemaVersion: profile.schemaVersion,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex')
    }
  };
}

export function signatureIssue(avatar?: SignatureEntity, cone?: SignatureEntity) {
  if (!avatar || !cone) return 'missing entity';
  if (avatar.rarity !== 5 || cone.rarity !== 5) return 'invalid rarity';
  if (!avatar.pathCode || avatar.pathCode !== cone.pathCode) return 'path mismatch';
}

export function validateSignatures(
  index: ReadonlyMap<string, string>,
  characters: SignatureEntity[],
  cones: SignatureEntity[]
) {
  const avatars = new Map(characters.map((a) => [a.id, a]));
  const equipment = new Map(cones.map((e) => [e.id, e]));
  for (const [id, avatar] of index) {
    const issue = signatureIssue(avatars.get(avatar), equipment.get(id));
    if (issue) throw new Error(`Signature profile AvatarID=${avatar} EquipmentID=${id}: ${issue}`);
  }
}
