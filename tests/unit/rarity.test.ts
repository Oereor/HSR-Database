import { describe, expect, it } from 'vitest';
import { getRarityColor } from '../../src/lib/domain/rarity';

describe('rarity presentation', () => {
  it.each([
    [5, 'var(--rarity-5)'],
    [4, 'var(--rarity-4)'],
    [3, 'var(--rarity-3)'],
    [2, 'var(--rarity-2)']
  ])('maps %s-star rarity to its shared presentation color', (rarity, color) => {
    expect(getRarityColor(rarity)).toBe(color);
  });

  it('leaves unsupported and missing rarities unstyled', () => {
    expect(getRarityColor(1)).toBeUndefined();
    expect(getRarityColor(undefined)).toBeUndefined();
  });
});
