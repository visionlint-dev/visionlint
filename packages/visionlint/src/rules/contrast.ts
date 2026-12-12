import type { Finding, LayoutNode, LayoutTree, Rect, RGBA, Rule, RuleConfig } from '../ir.js';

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
    const groups = new Map<
      string,
      {
        nodes: number[];
        texts: string[];
        rects: Rect[];
        ratio: number;
        required: number;
        foreground: string;
        background: string;
        fgRgb: { r: number; g: number; b: number };
        bgRgb: { r: number; g: number; b: number };
        fontSize: number;
        large: boolean;
      }
    >();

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

      // One root cause is one finding. A page whose secondary text is 3.8:1
      // has one problem, not sixty-four — reporting it sixty-four times
      // buries the one finding that matters.
      const key = `${hex(fg)}|${hex(bg)}|${min}`;
      const group = groups.get(key);
      if (group) {
        group.nodes.push(n.index);
        group.texts.push(n.text.trim().slice(0, 24));
        group.rects.push(n.rect);
        continue;
      }
      groups.set(key, {
        nodes: [n.index],
        texts: [n.text.trim().slice(0, 24)],
        rects: [n.rect],
        ratio,
        required: min,
        foreground: hex(fg),
        background: hex(bg),
        fgRgb: { r: fg.r, g: fg.g, b: fg.b },
        bgRgb: { r: bg.r, g: bg.g, b: bg.b },
        fontSize: size,
        large,
      });
    }

    for (const g of groups.values()) {
      const where = `${g.foreground} 压在 ${g.background} 上`;
      findings.push({
        rule: 'contrast',
        level: 'error',
        message:
          g.nodes.length === 1
            ? `「${g.texts[0]}」对比度只有 ${g.ratio.toFixed(2)}:1(要 ${g.required}:1)`
            : `${g.nodes.length} 处文字对比度只有 ${g.ratio.toFixed(2)}:1(要 ${g.required}:1)—— ${where}`,
        nodes: g.nodes,
        detail: {
          ratio: Math.round(g.ratio * 100) / 100,
          required: g.required,
          count: g.nodes.length,
          fontSize: g.fontSize,
          large: g.large,
          foreground: g.foreground,
          background: g.background,
          fgRgb: g.fgRgb,
          bgRgb: g.bgRgb,
          samples: g.texts.slice(0, 5),
        },
        guidelines: g.rects.map((r) => ({ kind: 'outline' as const, rect: r, color: 'bad' as const })),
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
export function effectiveBackground(tree: LayoutTree, index: number): RGBA | null {
  const layers: RGBA[] = [];
  // **From the element itself**, not from its parent. A button with an orange
  // background and dark text is dark-on-orange; looking only at ancestors
  // would measure it against the page and call it unreadable.
  let cursor: number | null = index;

  while (cursor !== null && cursor !== undefined) {
    const node: LayoutNode | undefined = tree.nodes[cursor];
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
