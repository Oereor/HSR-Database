import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  contrastRatio,
  resolveGameTextColor
} from '../../src/lib/components/shared/game-text-color';
import { getElementColor } from '../../src/lib/domain/elements';

const css = readFileSync('src/styles/theme.css', 'utf8');
function palette(selector: string) {
  const block = css.split(selector + ' {')[1].split('}')[0];
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+): #([\da-f]{6});/gi)].map(([, name, hex]) => [
      name,
      Array.from(Buffer.from(hex, 'hex'))
    ])
  );
}

it.each([':root', ':root.light'])('checks actual game text tokens on %s surfaces', (selector) => {
  const colors = palette(selector);
  const entries = Object.entries(colors).filter(([key]) =>
    /^(element-|rarity-|endgame-|game-|primary$|skill-scaling|positive|negative|warning|muted-foreground)/.test(
      key
    )
  );
  expect(entries.length).toBeGreaterThanOrEqual(25);
  for (const [key, color] of entries) {
    for (const surface of ['background', 'card', 'popover', 'sidebar', 'secondary', 'accent']) {
      expect(contrastRatio(color, colors[surface]), key + ' on ' + surface).toBeGreaterThanOrEqual(
        4.5
      );
    }
    const badge = colors.card.map((v, i) => Math.round(v * 0.9 + color[i] * 0.1));
    expect(contrastRatio(color, badge), key + ' badge').toBeGreaterThanOrEqual(4.5);
  }
});

it('keeps light controls, focus and artwork badges legible on the least favorable surface', () => {
  const colors = palette(':root.light');
  for (const base of ['background', 'sidebar', 'card', 'popover', 'secondary', 'accent']) {
    for (const key of ['input', 'tree-line', 'primary']) {
      expect(contrastRatio(colors[key], colors[base]), key + ' on ' + base).toBeGreaterThanOrEqual(
        3
      );
    }
    for (const key of [
      'foreground',
      'secondary-foreground',
      'text-muted',
      'gold-soft',
      'destructive',
      'info'
    ]) {
      expect(contrastRatio(colors[key], colors[base]), key + ' on ' + base).toBeGreaterThanOrEqual(
        4.5
      );
    }
  }
  const badge = colors.card.map((v) => Math.floor(v * 0.95));
  for (const rarity of [2, 3, 4, 5]) {
    expect(contrastRatio(colors['rarity-' + rarity], badge)).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrastRatio(colors.foreground, colors.background)).toBeGreaterThanOrEqual(4.5);
});

it('normalizes only opaque aliases and keeps unknown text readable after compositing', () => {
  expect(getElementColor('constructor')).toBe('inherit');
  expect(resolveGameTextColor('#F29E38FF')).toBe(resolveGameTextColor('#f29e38'));
  expect(resolveGameTextColor('url(foo)')).toBe('inherit');
  expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBe(21);
  for (const input of ['#123456', '#ffffff00', '#00ff00cc', '#00000080']) {
    const values = [
      ...resolveGameTextColor(input).matchAll(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/g)
    ];
    expect(values).toHaveLength(2);
    for (const [i, surface] of ['light', 'dark'].entries()) {
      const bg = palette(surface === 'light' ? ':root.light' : ':root').accent;
      const [r, g, b, a] = values[i].slice(1).map(Number);
      expect(
        contrastRatio(
          [r, g, b].map((v, j) => v * a + bg[j] * (1 - a)),
          bg
        )
      ).toBeGreaterThanOrEqual(4.5);
    }
  }
});
