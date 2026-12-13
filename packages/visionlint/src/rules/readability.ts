import type { Finding, LayoutNode, LayoutTree, Rect, Rule, RuleConfig } from '../ir.js';
import { bottom, right } from '../format.js';
import { hasText, isAncestor, labelOf, textNodes } from '../tree.js';

/**
 * Readability rules.
 *
 * These came out of a real page that was badly laid out (x-cmd/nameprice):
 * they are the checks that found a 120-cell brand wall bleeding onto a
 * comparison page, which no amount of eyeballing a screenshot would catch.
 */

/**
 * The boxes an element actually occupies.
 *
 * An inline element that wraps has a bounding box covering the union of its
 * line boxes — a wide empty band that other text can sit inside without ever
 * touching it. Using the union turns "text next to text" into "text on top
 * of text", so overlap is measured line box by line box.
 */
function boxesOf(node: LayoutNode) {
  return node.rects?.length ? node.rects : [node.rect];
}

function overlapRect(a: LayoutNode, b: LayoutNode, cfg: RuleConfig) {
  const boxesA = boxesOf(a);
  const boxesB = boxesOf(b);

  let best: { x: number; y: number; width: number; height: number; area: number } | null = null;
  for (const x of boxesA) {
    for (const y of boxesB) {
      const w = Math.min(right(x), right(y)) - Math.max(x.x, y.x);
      const h = Math.min(bottom(x), bottom(y)) - Math.max(x.y, y.y);
      if (w <= cfg.overlapEpsilon || h <= cfg.overlapEpsilon) continue;
      const area = w * h;
      if (!best || area > best.area) {
        best = { x: Math.max(x.x, y.x), y: Math.max(x.y, y.y), width: w, height: h, area };
      }
    }
  }
  if (!best) return null;

  const areaA = boxesA.reduce((s, r) => s + r.width * r.height, 0);
  const areaB = boxesB.reduce((s, r) => s + r.width * r.height, 0);
  const smaller = Math.min(areaA, areaB);
  // Grazing edges are not overlap; one has to cover a real share of the other.
  if (smaller > 0 && best.area / smaller < cfg.overlapMinRatio) return null;
  return { x: best.x, y: best.y, width: best.width, height: best.height };
}

export const overlap: Rule = {
  id: 'overlap',
  level: 'error',
  needs: ['occlusion'],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const texts = textNodes(tree).filter((n) => n.position !== 'fixed');
    const sorted = [...texts].sort((p, q) => p.rect.x - q.rect.x || p.index - q.index);
    const out: Finding[] = [];

    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i]!;
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j]!;
        // sweep-line prune: nothing further right can reach back to a
        if (b.rect.x >= right(a.rect)) break;
        if (isAncestor(tree, a.index, b.index) || isAncestor(tree, b.index, a.index)) continue;
        if ((a.coveredBy?.length ?? 0) > 0 || (b.coveredBy?.length ?? 0) > 0) continue;
        const o = overlapRect(a, b, cfg);
        if (!o) continue;
        out.push({
          rule: 'overlap',
          level: 'error',
          message: `「${labelOf(a)}」压着「${labelOf(b)}」`,
          nodes: [a.index, b.index],
          detail: { overlap: o, area: o.width * o.height },
          guidelines: [{ kind: 'outline', rect: o, color: 'bad' }],
        });
      }
    }
    return out;
  },
};

/**
 * True when the node lives inside a fixed-position ancestor.
 *
 * A fixed box is out of the flow: it is positioned against the viewport, and
 * neither it nor anything inside it can make the document scroll. A drawer
 * parked off-screen is the usual case — the whole panel sits past the right
 * edge, and reporting it as "overflows the screen" is a false positive.
 */
function inFixedSubtree(tree: LayoutTree, index: number): boolean {
  let cursor: number | null | undefined = index;
  while (cursor !== null && cursor !== undefined) {
    const node: LayoutNode | undefined = tree.nodes[cursor];
    if (!node) return false;
    if (node.position === 'fixed') return true;
    cursor = node.parent;
  }
  return false;
}

export const overflow: Rule = {
  id: 'overflow',
  level: 'error',
  needs: ['scrollers'],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const viewport = tree.canvas.width;
    const out: Finding[] = [];
    for (const n of tree.nodes) {
      if (inFixedSubtree(tree, n.index)) continue;
      if (n.inScroller) continue; // you can drag to it
      if (n.rect.width <= cfg.overflowMinWidth) continue;
      const over = right(n.rect) - viewport;
      if (over > cfg.overflowEpsilon) {
        out.push({
          rule: 'overflow',
          level: 'error',
          message: `「${labelOf(n)}」超出屏幕 ${Math.round(over)}px`,
          nodes: [n.index],
          detail: { over },
          guidelines: [{ kind: 'outline', rect: n.rect, color: 'bad' }],
        });
      }
    }
    return out;
  },
};

/**
 * 这一串里有没有哪个祖先用了省略号截断。
 *
 * 省略号常挂在容器上(格子的名字太长了就截断),被报的那一行往往在容器里面
 * —— 所以要沿祖先链找,不能只看自己。
 */
function hasEllipsis(tree: LayoutTree, n: LayoutNode): boolean {
  let cur: LayoutNode | undefined = n;
  for (let i = 0; i < 6 && cur; i++) {
    if (cur.textOverflow === 'ellipsis') return true;
    if (cur.parent === undefined || cur.parent === null) break;
    cur = tree.nodes[cur.parent];
  }
  return false;
}

export const truncated: Rule = {
  id: 'truncated',
  level: 'warn',
  needs: ['computedStyle'],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const out: Finding[] = [];
    for (const n of textNodes(tree)) {
      if (n.scrollWidth === undefined || n.clientWidth === undefined) continue;
      if (n.scrollWidth <= n.clientWidth + cfg.truncateEpsilon) continue;
      if (n.overflowX === 'visible') continue;
      // 藏起来的文字(给读屏与搜索引擎看的那种,盒子只有一两像素)——
      // 谁也看不见它,不报「被切了」
      if (n.rect.width < 3 || n.rect.height < 3) continue;
      // 省略号是设计(名字太长就截断),不是「内容被切没了」
      // (x-cmd.com/iconbase 的图标格子就是这么做的)
      // 省略号常挂在祖先上,字在更里面的元素里 —— 沿链往上找
      if (hasEllipsis(tree, n)) continue;
      out.push({
        rule: 'truncated',
        level: 'warn',
        message: `「${labelOf(n)}」被切了`,
        nodes: [n.index],
        detail: { scrollWidth: n.scrollWidth, clientWidth: n.clientWidth },
        guidelines: [{ kind: 'outline', rect: n.rect, color: 'bad' }],
      });
    }
    return out;
  },
};

export const tiny: Rule = {
  id: 'tiny',
  level: 'warn',
  needs: ['computedStyle'],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    // One root cause, one finding: a table of 200 rows with 11px labels has
    // one problem, not two hundred.
    const groups = new Map<number, { nodes: number[]; texts: string[]; rects: Rect[] }>();

    for (const n of textNodes(tree)) {
      if (n.fontSize === undefined) continue;
      if (n.fontSize >= cfg.minFontSize) continue;

      const g = groups.get(n.fontSize);
      if (g) {
        g.nodes.push(n.index);
        g.texts.push(labelOf(n));
        g.rects.push(n.rect);
      } else {
        groups.set(n.fontSize, { nodes: [n.index], texts: [labelOf(n)], rects: [n.rect] });
      }
    }

    const out: Finding[] = [];
    for (const [size, g] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
      out.push({
        rule: 'tiny',
        level: 'warn',
        message:
          g.nodes.length === 1
            ? `${size}px 的「${g.texts[0]}」太小`
            : `${g.nodes.length} 处文字只有 ${size}px(要 ≥ ${cfg.minFontSize}px)`,
        nodes: g.nodes,
        detail: { fontSize: size, count: g.nodes.length, samples: g.texts.slice(0, 5) },
        guidelines: g.rects
          .slice(0, 40)
          .map((r) => ({ kind: 'outline' as const, rect: r, color: 'bad' as const })),
      });
    }
    return out;
  },
};

/**
 * WCAG 2.5.8's spacing exception.
 *
 * An undersized target is compliant if a 24 CSS pixel circle centred on its
 * bounding box touches nothing else: no other target's box, and no other
 * target's own 24 pixel circle. A 23px tall link with room around it is
 * fine; the same link three pixels from its neighbour is not.
 *
 * Without this, every tight-but-adequate header nav gets reported, and a
 * report that cries wolf on every page teaches the reader to skip it.
 */
function spacingSaves(tree: LayoutTree, targets: LayoutNode[], n: LayoutNode): boolean {
  const cx = n.rect.x + n.rect.width / 2;
  const cy = n.rect.y + n.rect.height / 2;
  const r = 12; // 24 CSS pixel diameter

  for (const o of targets) {
    if (o.index === n.index) continue;

    // 圆碰到别的目标的框
    const dx = Math.max(o.rect.x - cx, 0, cx - (o.rect.x + o.rect.width));
    const dy = Math.max(o.rect.y - cy, 0, cy - (o.rect.y + o.rect.height));
    if (Math.hypot(dx, dy) < r) return false;

    // 圆碰到别的目标的圆
    const ox = o.rect.x + o.rect.width / 2;
    const oy = o.rect.y + o.rect.height / 2;
    if (Math.hypot(cx - ox, cy - oy) < r * 2) return false;
  }
  return true;
}

/**
 * WCAG 2.5.8 的行内例外:目标在句子里 —— 它的尺寸被行高限死,不是缺陷。
 *
 * 怎么认「在句子里」:父节点除了这个目标,还有别的文字。
 * (x-cmd.com/iconbase/compose 的说明文字里就有一个 search-index.json 的链接。)
 */
function inSentence(tree: LayoutTree, n: LayoutNode): boolean {
  if (n.parent === undefined || n.parent === null) return false;
  const parent = tree.nodes[n.parent];
  if (!parent) return false;
  const rest = (parent.text || '').replace(n.text || '', '').trim();
  return rest.length > 0;
}

export const tap: Rule = {
  id: 'tap',
  level: 'warn',
  needs: ['semantics'],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    // One root cause, one finding. A nav whose links are all 21px tall has
    // one problem, not nine.
    const groups = new Map<
      string,
      {
        nodes: number[];
        sels: string[];
        rects: Rect[];
        w: number;
        h: number;
      }
    >();

    // The targets, by the same definition the rule uses: interactive, not
    // inline. The spacing exception is measured against these.
    const targets = tree.nodes.filter(
      (n) => n.isControl && n.display !== 'inline' && !inSentence(tree, n),
    );

    for (const n of targets) {
      const tooNarrow = n.rect.width < cfg.minTapSize;
      const tooShort = n.rect.height < cfg.minTapSize;
      if (!tooNarrow && !tooShort) continue;
      // 23px 高但四周有空间 —— WCAG 2.5.8 的间距例外,不是缺陷
      if (spacingSaves(tree, targets, n)) continue;

      const w = Math.round(n.rect.width);
      const h = Math.round(n.rect.height);
      const key = `${tooNarrow ? 'w' : ''}${tooShort ? 'h' : ''}|${w}|${h}`;
      const g = groups.get(key);
      if (g) {
        g.nodes.push(n.index);
        g.sels.push(n.sel ?? '');
        g.rects.push(n.rect);
      } else {
        groups.set(key, { nodes: [n.index], sels: [n.sel ?? ''], rects: [n.rect], w, h });
      }
    }

    const out: Finding[] = [];
    for (const g of groups.values()) {
      const parts: string[] = [];
      if (g.w < cfg.minTapSize) parts.push(`宽只有 ${g.w}`);
      if (g.h < cfg.minTapSize) parts.push(`高只有 ${g.h}`);
      const what = parts.join('、');
      out.push({
        rule: 'tap',
        level: 'warn',
        message:
          g.nodes.length === 1
            ? `可点区域只有 ${g.w}×${g.h}(${g.sels[0]})`
            : `${g.nodes.length} 处可点区域${what}(要 ${cfg.minTapSize}×${cfg.minTapSize})`,
        nodes: g.nodes,
        detail: { width: g.w, height: g.h, count: g.nodes.length, samples: g.sels.slice(0, 5) },
        guidelines: g.rects.map((r) => ({ kind: 'outline' as const, rect: r, color: 'bad' as const })),
      });
    }
    return out;
  },
};

export const jump: Rule = {
  id: 'jump',
  level: 'info',
  needs: ['computedStyle'],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const sizes = [...new Set(textNodes(tree).map((n) => n.fontSize).filter((f): f is number => f !== undefined))].sort(
      (a, b) => b - a,
    );
    const out: Finding[] = [];
    for (let i = 0; i < sizes.length - 1; i++) {
      const big = sizes[i]!;
      const small = sizes[i + 1]!;
      if (big / small > cfg.fontJumpRatio) {
        out.push({
          rule: 'jump',
          level: 'info',
          message: `字号从 ${small}px 直接跳到 ${big}px`,
          nodes: [],
          detail: { from: small, to: big, ratio: big / small },
        });
      }
    }
    return out;
  },
};

export const hues: Rule = {
  id: 'hues',
  level: 'info',
  needs: ['computedStyle'],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const hues = new Set<number>();
    for (const n of tree.nodes) {
      const c = n.color;
      if (!c) continue;
      const mx = Math.max(c.r, c.g, c.b);
      const mn = Math.min(c.r, c.g, c.b);
      if (mx - mn < cfg.hueGrayRange) continue; // greys do not count
      let h: number;
      if (mx === c.r) h = ((c.g - c.b) / (mx - mn)) % 6;
      else if (mx === c.g) h = (c.b - c.r) / (mx - mn) + 2;
      else h = (c.r - c.g) / (mx - mn) + 4;
      h = Math.round((((h * 60) + 360) % 360) / 15) * 15;
      hues.add(h);
    }
    if (hues.size <= cfg.maxHues) return [];
    return [
      {
        rule: 'hues',
        level: 'info',
        message: `一屏里有 ${hues.size} 种色相`,
        nodes: [],
        detail: { hues: [...hues].sort((a, b) => a - b) },
      },
    ];
  },
};
