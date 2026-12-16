const RARITY_COLORS: Readonly<Partial<Record<number, string>>> = {
  5: 'var(--rarity-5)',
  4: 'var(--rarity-4)',
  3: 'var(--rarity-3)',
  2: 'var(--rarity-2)'
};

export const getRarityColor = (rarity: number | undefined): string | undefined =>
  rarity === undefined ? undefined : RARITY_COLORS[rarity];
