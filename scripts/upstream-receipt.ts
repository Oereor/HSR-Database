import { canonicalJsonDigest } from './data/source-metadata.js';
import type { UpstreamLock } from './deployment/lock.js';

export interface ValidationReceipt {
  schemaVersion: 1;
  verifiedAt: string;
  input: string;
  dataRevision: string;
  demandDigest: string;
  covered: number;
  excluded: number;
  selected: UpstreamLock;
  rejectedAsset?: { commit: string; missing: number };
}

export function receiptInput(
  worktree: string,
  selected: UpstreamLock,
  heads: { turnBasedGameData: string; hsrAssets: string },
  env: NodeJS.ProcessEnv
) {
  return canonicalJsonDigest([
    worktree,
    selected,
    heads,
    process.version,
    process.platform,
    process.arch,
    env.npm_config_user_agent ?? ''
  ]);
}

const isDigest = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

export function matchingReceipt(
  value: unknown,
  expected: string | undefined,
  lock: UpstreamLock,
  now = Date.now()
): value is ValidationReceipt {
  if (!expected || !value || typeof value !== 'object') return false;
  const receipt = value as Partial<ValidationReceipt>;
  if (typeof receipt.verifiedAt !== 'string') return false;
  const age = now - Date.parse(receipt.verifiedAt);
  return (
    receipt.schemaVersion === 1 &&
    receipt.input === expected &&
    age >= 0 &&
    age < 7 * 24 * 60 * 60 * 1000 &&
    isDigest(receipt.dataRevision) &&
    isDigest(receipt.demandDigest) &&
    Number.isSafeInteger(receipt.covered) &&
    Number(receipt.covered) > 0 &&
    Number.isSafeInteger(receipt.excluded) &&
    Number(receipt.excluded) >= 0 &&
    canonicalJsonDigest(receipt.selected ?? null) === canonicalJsonDigest(lock)
  );
}
