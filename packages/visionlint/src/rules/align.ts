import type { Finding, LayoutNode, LayoutTree, Rule, RuleConfig } from '../ir.js';
import { bottom, right } from '../format.js';
import { isAlignable, labelOf } from '../tree.js';

/**
 * Alignment.
 *
 * Grouping by (parent, kind) rather than by global coordinate clustering is
 * what keeps this quiet: a page full of unrelated boxes never forms a group,
 * so only siblings that genuinely belong together are compared.
 */
/**
 * True when the node's position is decided by the text flow, not the author.
 *
 * An inline element that wrapped to the next line sits lower than its
 * siblings — that is how text works, not a misalignment. Comparing the tops
 * of inline elements across lines compares apples to oranges, so they are
 * left out. `inline-block` has its own box and stays in.
 */
function isInline(node: LayoutNode): boolean {
  return node.display === 'inline';
}

export const align: Rule = {
  id: 'align',
  level: 'warn',
  needs: [],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const groups = new Map<string, LayoutNode[]>();

    for (const n of tree.nodes) {
      if (!isAlignable(n)) continue;
      if (isInline(n)) continue;
      const key = `${n.parent ?? -1}|${n.kind}`;
      const g = groups.get(key);
      if (g) g.push(n);
      else groups.set(key, [n]);
    }

    const out: Finding[] = [];

    for (const group of groups.values()) {
      if (group.length < cfg.alignGroupMin) continue;

      // mode of the left edges, ties broken towards the smaller coordinate
      const counts = new Map<number, number>();
      for (const n of group) counts.set(n.rect.x, (counts.get(n.rect.x) ?? 0) + 1);
      let mode = group[0]!.rect.x;
      let best = -1;
      for (const [x, c] of [...counts.entries()].sort((a, b) => a[0] - b[0])) {
        if (c > best) {
          best = c;
          mode = x;
        }
      }
      if (best / group.length < cfg.alignModeRatio) continue;

      for (const n of group) {
        const delta = n.rect.x - mode;
        if (Math.abs(delta) <= cfg.alignTolerance) continue;
        out.push({
          rule: 'align',
          level: 'warn',
          message: `「${labelOf(n)}」左边差 ${delta}px(同组多数在 ${mode})`,
          nodes: [n.index],
          detail: { delta, mode, groupSize: group.length },
          guidelines: [
            { kind: 'line', axis: 'x', pos: mode, from: topmost(group), to: bottommost(group), color: 'ok', dash: true },
            {
              kind: 'ruler',
              axis: 'x',
              from: Math.min(mode, n.rect.x),
              to: Math.max(mode, n.rect.x),
              at: n.rect.y,
              label: `${delta}px`,
            },
          ],
        });
      }
    }

    return out;
  },
};

function topmost(group: LayoutNode[]): number {
  return Math.min(...group.map((n) => n.rect.y));
}

function bottommost(group: LayoutNode[]): number {
  return Math.max(...group.map((n) => bottom(n.rect)));
}

/**
 * Baseline alignment (top edges) shares the grouping logic with left edges
 * but compares a different edge. Kept separate so the two never entangle.
 */
export const alignTop: Rule = {
  id: 'align-top',
  level: 'warn',
  needs: [],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const groups = new Map<string, LayoutNode[]>();
    for (const n of tree.nodes) {
      if (!isAlignable(n)) continue;
      if (isInline(n)) continue;
      const key = `${n.parent ?? -1}|${n.kind}`;
      const g = groups.get(key);
      if (g) g.push(n);
      else groups.set(key, [n]);
    }

    const out: Finding[] = [];
    for (const group of groups.values()) {
      if (group.length < cfg.alignGroupMin) continue;
      const counts = new Map<number, number>();
      for (const n of group) counts.set(n.rect.y, (counts.get(n.rect.y) ?? 0) + 1);
      let mode = group[0]!.rect.y;
      let best = -1;
      for (const [y, c] of [...counts.entries()].sort((a, b) => a[0] - b[0])) {
        if (c > best) {
          best = c;
          mode = y;
        }
      }
      if (best / group.length < cfg.alignModeRatio) continue;

      for (const n of group) {
        const delta = n.rect.y - mode;
        if (Math.abs(delta) <= cfg.alignTolerance) continue;
        out.push({
          rule: 'align-top',
          level: 'warn',
          message: `「${labelOf(n)}」上边差 ${delta}px(同组多数在 ${mode})`,
          nodes: [n.index],
          detail: { delta, mode, groupSize: group.length },
          guidelines: [
            { kind: 'line', axis: 'y', pos: mode, from: leftmost(group), to: rightmost(group), color: 'ok', dash: true },
            {
              kind: 'ruler',
              axis: 'y',
              from: Math.min(mode, n.rect.y),
              to: Math.max(mode, n.rect.y),
              at: n.rect.x,
              label: `${delta}px`,
            },
          ],
        });
      }
    }
    return out;
  },
};

function leftmost(group: LayoutNode[]): number {
  return Math.min(...group.map((n) => n.rect.x));
}

function rightmost(group: LayoutNode[]): number {
  return Math.max(...group.map((n) => right(n.rect)));
}
