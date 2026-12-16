const known = new Map([
  ['#f29e38', 'var(--game-emphasis)'],
  ['#de7a66', 'var(--game-coral)'],
  ['#cb2f2f', 'var(--game-red)'],
  ['#f9b0f0', 'var(--game-pink)']
]);
const cache = new Map<string, string>();

function luminance(rgb: number[]) {
  return rgb.reduce((sum, channel, index) => {
    const c = channel / 255;
    return (
      sum +
      [0.2126, 0.7152, 0.0722][index] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    );
  }, 0);
}

export function contrastRatio(a: number[], b: number[]) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Conservative neutral surfaces include a margin for hover and tinted badges.
function adapt(rgb: number[], alpha: number, dark: boolean) {
  const surface = dark ? 48 : 218;
  const target = dark ? 255 : 0;
  const background = [surface, surface, surface];
  // Preserve transparency if possible. Increase opacity for otherwise unreadable text.
  for (const opacity of [alpha, 1]) {
    for (let step = 0; step <= 100; step++) {
      const color = rgb.map((c) => Math.round(c + ((target - c) * step) / 100));
      const composite = color.map((c) => Math.round(c * opacity + surface * (1 - opacity)));
      if (contrastRatio(composite, background) >= 4.55)
        return 'rgb(' + color.join(' ') + ' / ' + opacity + ')';
    }
  }
  return dark ? 'white' : 'black';
}

export function resolveGameTextColor(raw: string): string {
  if (!/^#[a-f0-9]{6}(?:[a-f0-9]{2})?$/i.test(raw)) return 'inherit';
  const key = raw.toLowerCase().replace(/^(#.{6})ff$/, '$1');
  const existing = known.get(key) ?? cache.get(key);
  if (existing) return existing;
  const rgb = [1, 3, 5].map((i) => parseInt(key.slice(i, i + 2), 16));
  const alpha = key.length === 9 ? parseInt(key.slice(7), 16) / 255 : 1;
  const value = 'light-dark(' + adapt(rgb, alpha, false) + ', ' + adapt(rgb, alpha, true) + ')';
  if (cache.size >= 512) cache.clear();
  cache.set(key, value);
  return value;
}
