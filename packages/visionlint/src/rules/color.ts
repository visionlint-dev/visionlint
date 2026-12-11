import type { Finding, LayoutTree, Rule, RuleConfig } from '../ir.js';

interface Area {
  r: number;
  g: number;
  b: number;
  share: number;
  nodes: number[];
}

/**
 * 60-30-10: one dominant colour, one supporting, one accent.
 *
 * The area each colour covers is what makes a palette read as composed
 * rather than busy. This is a judgement about balance, so it stays at info.
 *
 * Overlapping elements are counted separately, which flatters colours that
 * sit on top of others. The proportions are approximate; the direction of
 * the finding is what matters.
 */
export const colorRatio: Rule = {
  id: 'color-60-30-10',
  level: 'info',
  needs: ['computedStyle'],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const byColor = new Map<string, Area>();
    const minShare = cfg.colorMinShare;

    for (const n of tree.nodes) {
      const c = n.background;
      if (!c || c.a < 0.05) continue;

      // A child painted the same colour as its parent adds nothing.
      const parent = n.parent !== null ? tree.nodes[n.parent] : undefined;
      if (parent?.background && sameColor(parent.background, c)) continue;

      const area = n.rect.width * n.rect.height;
      if (area <= 0) continue;

      const key = `${c.r},${c.g},${c.b}`;
      const entry = byColor.get(key);
      if (entry) {
        entry.share += area;
        entry.nodes.push(n.index);
      } else {
        byColor.set(key, { r: c.r, g: c.g, b: c.b, share: area, nodes: [n.index] });
      }
    }

    // The shares are relative to the painted area, not to the canvas. A canvas
    // that is mostly empty is not a palette problem — what matters is how the
    // colours you used divide up between themselves.
    const painted = [...byColor.values()].reduce((sum, a) => sum + a.share, 0);
    if (painted <= 0) return [];

    const areas = [...byColor.values()]
      .map((a) => ({ ...a, share: a.share / painted }))
      .filter((a) => a.share >= minShare)
      .sort((a, b) => b.share - a.share);

    if (!areas.length) return [];

    const findings: Finding[] = [];
    const top = areas[0]!;

    if (top.share < cfg.colorDominantMin) {
      findings.push({
        rule: 'color-60-30-10',
        level: 'info',
        message: `没有主色压住场面(最多的一种只占 ${pct(top.share)},${areas.length} 种颜色平分)`,
        nodes: top.nodes.slice(0, 4),
        detail: { top: hex(top), shares: areas.map((a) => ({ color: hex(a), share: a.share })) },
      });
    }

    if (areas.length > cfg.colorMaxKinds) {
      findings.push({
        rule: 'color-60-30-10',
        level: 'info',
        message: `画面里有 ${areas.length} 种看得见的颜色`,
        nodes: [],
        detail: { kinds: areas.length, shares: areas.map((a) => ({ color: hex(a), share: a.share })) },
      });
    }

    return findings;
  },
};

function sameColor(a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }): boolean {
  return a.r === b.r && a.g === b.g && a.b === b.b;
}

function hex(c: { r: number; g: number; b: number }): string {
  const h = (v: number) => v.toString(16).padStart(2, '0');
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

function pct(share: number): string {
  return `${Math.round(share * 100)}%`;
}
