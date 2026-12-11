import type { Finding, LayoutTree, RGBA, Rule, RuleConfig } from '../ir.js';

/**
 * WCAG contrast.
 *
 * The hard part is not the formula, it is finding the colour the text is
 * actually sitting on. A text element's own background is usually
 * transparent, so the real background is the nearest ancestor that paints
 * one — and if that one is translucent, it has to be composited over the
 * next one down, and so on.
 *
 * DOM channel only: in a vector design there is no cascade to walk, and a
 * shape "under" a text is a sibling, not an ancestor.
 */
export const contrast: Rule = {
  id: 'contrast',
  level: 'error',
  needs: ['computedStyle'],
  channels: ['dom'],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const findings: Finding[] = [];

    for (const n of tree.nodes) {
      if (!n.text || !n.text.trim()) continue;
      if (n.color === undefined) continue;

      const bg = effectiveBackground(tree, n.index);
      if (!bg) continue; // no opaque background anywhere up the chain — cannot judge

      const fg = composite(n.color, bg);
      const ratio = contrastRatio(fg, bg);

      const size = n.fontSize ?? 0;
      const bold = (n.fontWeight ?? 400) >= 700;
      const large = size >= cfg.contrastLargeSize || (bold && size >= cfg.contrastLargeBoldSize);
      const min = large ? cfg.contrastMinLarge : cfg.contrastMinNormal;

      if (ratio >= min) continue;

      findings.push({
        rule: 'contrast',
        level: 'error',
        message: `「${n.text.trim().slice(0, 24)}」对比度只有 ${ratio.toFixed(2)}:1(要 ${min}:1)`,
        nodes: [n.index],
        detail: {
          ratio: Math.round(ratio * 100) / 100,
          required: min,
          fontSize: size,
          large,
          foreground: hex(fg),
          background: hex(bg),
        },
        guidelines: [{ kind: 'outline', rect: n.rect, color: 'bad' }],
      });
    }

    return findings;
  },
};

/**
 * The colour behind a node, composited down the ancestor chain.
 *
 * Returns null when nothing opaque was found: a transparent page has no
 * defined background, and guessing one would produce confident nonsense.
 */
function effectiveBackground(tree: LayoutTree, index: number): RGBA | null {
  const layers: RGBA[] = [];
  let cursor = tree.nodes[index]?.parent ?? null;

  while (cursor !== null && cursor !== undefined) {
    const node = tree.nodes[cursor];
    if (!node) break;
    const bg = node.background;
    if (bg && bg.a > 0) {
      layers.push(bg);
      if (bg.a >= 1) break;
    }
    cursor = node.parent;
  }

  // The page's own background is the floor — it applies whether or not any
  // ancestor painted one. Without it there is nothing to measure against, so
  // the rule says so rather than guessing.
  const base = tree.background;
  if (!base) return null;
  let out: RGBA = base;
  for (let i = layers.length - 1; i >= 0; i--) out = composite(layers[i]!, out);
  return out;
}

/** Source over destination. */
function composite(src: RGBA, dst: RGBA): RGBA {
  if (src.a >= 1) return { r: src.r, g: src.g, b: src.b, a: 1 };
  const a = src.a + dst.a * (1 - src.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: Math.round((src.r * src.a + dst.r * dst.a * (1 - src.a)) / a),
    g: Math.round((src.g * src.a + dst.g * dst.a * (1 - src.a)) / a),
    b: Math.round((src.b * src.a + dst.b * dst.a * (1 - src.a)) / a),
    a,
  };
}

/** WCAG relative luminance. */
function luminance(c: RGBA): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

/** WCAG contrast ratio, 1 to 21. */
export function contrastRatio(a: RGBA, b: RGBA): number {
  const la = luminance(a);
  const lb = luminance(b);
  const light = Math.max(la, lb);
  const dark = Math.min(la, lb);
  return (light + 0.05) / (dark + 0.05);
}

function hex(c: RGBA): string {
  const h = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}
