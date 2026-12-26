import { expect, it } from 'vitest';
import type { UpstreamLock } from '../../scripts/deployment/lock';
import { matchingReceipt, receiptInput } from '../../scripts/upstream-receipt';

const lock: UpstreamLock = {
  schemaVersion: 2,
  turnBasedGameData: { repository: 'https://example.test/data.git', commit: 'a'.repeat(40) },
  hsrAssets: { repository: 'https://example.test/assets.git', commit: 'b'.repeat(40) }
};
const heads = { turnBasedGameData: lock.turnBasedGameData.commit, hsrAssets: 'c'.repeat(40) };
const now = Date.parse('2026-12-26T00:00:00Z');
const input = receiptInput('tree', lock, heads, {});
const receipt = {
  schemaVersion: 1,
  verifiedAt: new Date(now - 1000).toISOString(),
  input,
  dataRevision: 'a'.repeat(64),
  demandDigest: 'b'.repeat(64),
  covered: 7,
  excluded: 1,
  selected: lock,
  rejectedAsset: { commit: heads.hsrAssets, missing: 2 }
};

it('recognizes a verified unchanged asset fallback only for the same inputs', () => {
  expect(matchingReceipt(receipt, input, lock, now)).toBe(true);
  expect(matchingReceipt(receipt, receiptInput('changed', lock, heads, {}), lock, now)).toBe(false);
  const newHeads = { ...heads, hsrAssets: 'd'.repeat(40) };
  expect(matchingReceipt(receipt, receiptInput('tree', lock, newHeads, {}), lock, now)).toBe(false);
});

it('requires fresh, complete product evidence', () => {
  expect(matchingReceipt(undefined, input, lock, now)).toBe(false);
  expect(matchingReceipt(receipt, undefined, lock, now)).toBe(false);
  expect(matchingReceipt(receipt, input, lock, now + 7 * 86_400_000)).toBe(false);
  expect(matchingReceipt({ ...receipt, dataRevision: '' }, input, lock, now)).toBe(false);
  expect(matchingReceipt({ ...receipt, verifiedAt: { toString: null } }, input, lock, now)).toBe(
    false
  );
  expect(matchingReceipt({ ...receipt, covered: 0 }, input, lock, now)).toBe(false);
});
