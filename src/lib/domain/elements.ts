export const ELEMENT_COLORS = {
  Physical: 'var(--element-physical)',
  Fire: 'var(--element-fire)',
  Ice: 'var(--element-ice)',
  Lightning: 'var(--element-lightning)',
  Wind: 'var(--element-wind)',
  Quantum: 'var(--element-quantum)',
  Imaginary: 'var(--element-imaginary)'
} as const;

export type ElementType = keyof typeof ELEMENT_COLORS;

/** Upstream calls the lightning element `Thunder`; the domain model uses `Lightning`. */
export function normalizeElementType(element: string | undefined): string | undefined {
  return element === 'Thunder' ? 'Lightning' : element;
}

export function isElementType(element: string | undefined): element is ElementType {
  return Boolean(element && Object.hasOwn(ELEMENT_COLORS, element));
}

/** Canonical element text colour. Unknown upstream values remain readable. */
export function getElementColor(element: string | undefined): string {
  const normalized = normalizeElementType(element);
  return normalized && isElementType(normalized) ? ELEMENT_COLORS[normalized] : 'inherit';
}
