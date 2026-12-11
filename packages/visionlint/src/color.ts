/**
 * Colour maths, for contrast.
 *
 * WCAG relative luminance and contrast ratio, plus the one thing a linter
 * needs beyond them: what the colour would have to be to pass.
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** WCAG relative luminance. */
export function luminance(c: Rgb): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

/** WCAG contrast ratio, 1 to 21. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = luminance(a);
  const lb = luminance(b);
  const light = Math.max(la, lb);
  const dark = Math.min(la, lb);
  return (light + 0.05) / (dark + 0.05);
}

export function toHex(c: Rgb): string {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

export function fromHex(hex: string): Rgb {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

/**
 * The colour the text would need to be to reach `target` against `bg`.
 *
 * Move away from the background, keeping the hue as much as possible: lighten
 * a dark-on-light pair, darken a light-on-dark one. Returns the original when
 * it already passes.
 */
export function adjustForContrast(fg: Rgb, bg: Rgb, target: number): Rgb {
  if (contrastRatio(fg, bg) >= target) return fg;

  const bgLum = luminance(bg);
  const goLighter = bgLum < 0.5;

  let best = fg;
  for (let step = 1; step <= 100; step++) {
    const t = step / 100;
    const candidate: Rgb = goLighter
      ? {
          r: fg.r + (255 - fg.r) * t,
          g: fg.g + (255 - fg.g) * t,
          b: fg.b + (255 - fg.b) * t,
        }
      : {
          r: fg.r * (1 - t),
          g: fg.g * (1 - t),
          b: fg.b * (1 - t),
        };
    best = candidate;
    if (contrastRatio(candidate, bg) >= target) break;
  }
  return best;
}
