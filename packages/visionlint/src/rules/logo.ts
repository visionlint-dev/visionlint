import type { Finding, LayoutNode, LayoutTree, Rule, RuleConfig } from '../ir.js';

/**
 * 图标/logo 的审美规则。
 *
 * 这些不是「信息读不到」那种硬错,而是**看着不像个图标**:太小、没居中、
 * 细节太多、颜色太杂、笔画细到看不见。24×24 的格子里,这些直接决定它好不好认。
 *
 * 阈值全是**画布的比例**,不是绝对像素 —— 同一个图标放大十倍,判定不变 ✓
 *
 * 规则是为图标调的(方形小画布、一枚主体)。画别的矢量稿时阈值可以调,
 * 或者用 `--skip logo-size,...` 关掉 ✓
 */

/** 画布上真正着墨的地方 —— 图元(不含组)的包围盒并集 */
function inkOf(tree: LayoutTree) {
  const leaves = tree.nodes.filter((n) => n.kind !== 'group' && n.rect.width > 0 && n.rect.height > 0);
  if (!leaves.length) return null;
  const x0 = Math.min(...leaves.map((n) => n.rect.x));
  const y0 = Math.min(...leaves.map((n) => n.rect.y));
  const x1 = Math.max(...leaves.map((n) => n.rect.x + n.rect.width));
  const y1 = Math.max(...leaves.map((n) => n.rect.y + n.rect.height));
  return { x0, y0, x1, y1, leaves };
}

/**
 * 色相(30° 一档)。
 *
 * **淡的颜色不算色相** —— 墨色与底色是「灰」不是「色」。
 * 这一条一开始写错了:拿饱和度 0.12 当门槛,结果房子里那支墨色(#334155 这种
 * 暗灰蓝,饱和度 0.25)被算成一个色相 —— 等于每个图标白送一个色相,
 * 「颜色太杂」于是平白多报。门槛提到 0.45,只数真颜色 ✓
 */
function hueOf(c: { r: number; g: number; b: number } | undefined): number | null {
  if (!c) return null;
  const { r, g, b } = c;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return null;
  const l = (max + min) / 2 / 255;
  const sat = l > 0.5 ? (max - min) / (510 - max - min) : (max - min) / (max + min);
  if (sat < 0.45 || l > 0.94 || l < 0.06) return null;
  const d = max - min;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  // 分桶到 30° 一档 —— 注意括号:先算角度,再分桶,别把 *30 落进 round 里
  // (落进去就等于没分桶:198°/200°/204° 三个蓝会算成三个色相 ✗)
  const deg = ((h * 60) + 360) % 360;
  return Math.round(deg / 30) * 30;
}

/** 图形出了画布 —— 会被裁掉一截,这是硬错 */
export const logoBleed: Rule = {
  id: 'logo-bleed',
  level: 'error',
  needs: ['transform'],
  channels: ['svg'],
  scope: 'logo',
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const ink = inkOf(tree);
    if (!ink) return [];
    const { width: cw, height: ch } = tree.canvas;
    const over = Math.max(ink.x1 - cw, ink.y1 - ch, -ink.x0, -ink.y0);
    const limit = cfg.logoBleedEpsilon * Math.min(cw, ch);
    if (over <= limit) return [];
    return [
      {
        rule: 'logo-bleed',
        level: 'error',
        message: `图形出了画布 ${over.toFixed(2)}px —— 裁切时会少一截`,
        nodes: ink.leaves.map((n) => n.index),
        detail: { over, canvas: tree.canvas, ink: { x: ink.x0, y: ink.y0, width: ink.x1 - ink.x0, height: ink.y1 - ink.y0 } },
        guidelines: [
          { kind: 'outline', rect: { x: 0, y: 0, width: cw, height: ch }, color: 'neutral' },
          { kind: 'outline', rect: { x: ink.x0, y: ink.y0, width: ink.x1 - ink.x0, height: ink.y1 - ink.y0 }, color: 'bad' },
        ],
      },
    ];
  },
};

/** 图形太小 —— 24px 的格子里缩成一小块,认不出来 */
export const logoSize: Rule = {
  id: 'logo-size',
  level: 'warn',
  needs: ['transform'],
  channels: ['svg'],
  scope: 'logo',
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const ink = inkOf(tree);
    if (!ink) return [];
    const { width: cw, height: ch } = tree.canvas;
    const fill = Math.max((ink.x1 - ink.x0) / cw, (ink.y1 - ink.y0) / ch);
    if (fill >= cfg.logoMinFill) return [];
    return [
      {
        rule: 'logo-size',
        level: 'warn',
        message: `图形只占画布的 ${(fill * 100).toFixed(0)}% —— 在 24px 的格子里缩得太小`,
        nodes: ink.leaves.map((n) => n.index),
        detail: { fill, minFill: cfg.logoMinFill, canvas: tree.canvas },
        guidelines: [
          { kind: 'outline', rect: { x: 0, y: 0, width: cw, height: ch }, color: 'neutral' },
          { kind: 'outline', rect: { x: ink.x0, y: ink.y0, width: ink.x1 - ink.x0, height: ink.y1 - ink.y0 }, color: 'bad' },
        ],
      },
    ];
  },
};

/** 没居中 —— 主体偏一边,一眼看上去「没摆正」 */
export const logoCenter: Rule = {
  id: 'logo-center',
  level: 'warn',
  needs: ['transform'],
  channels: ['svg'],
  scope: 'logo',
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const ink = inkOf(tree);
    if (!ink) return [];
    const { width: cw, height: ch } = tree.canvas;
    const dx = (ink.x0 + ink.x1) / 2 - cw / 2;
    const dy = (ink.y0 + ink.y1) / 2 - ch / 2;
    const tol = cfg.logoCenterTol * Math.min(cw, ch);
    if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) return [];
    const off = Math.hypot(dx, dy);
    return [
      {
        rule: 'logo-center',
        level: 'warn',
        message: `主体偏了 ${off.toFixed(2)}px(横 ${dx.toFixed(2)} / 竖 ${dy.toFixed(2)})—— 看着没摆正`,
        nodes: ink.leaves.map((n) => n.index),
        detail: { dx, dy, tol },
        guidelines: [
          { kind: 'line', axis: 'x', pos: cw / 2, from: 0, to: ch, color: 'bad', dash: true },
          { kind: 'line', axis: 'y', pos: ch / 2, from: 0, to: cw, color: 'bad', dash: true },
          { kind: 'outline', rect: { x: ink.x0, y: ink.y0, width: ink.x1 - ink.x0, height: ink.y1 - ink.y0 }, color: 'bad' },
        ],
      },
    ];
  },
};

/** 细节太多 —— 每个细节缩到 24px 都糊成一团,不如没有 */
export const logoDetail: Rule = {
  id: 'logo-detail',
  level: 'warn',
  needs: ['transform'],
  channels: ['svg'],
  scope: 'logo',
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const ink = inkOf(tree);
    if (!ink) return [];
    const n = ink.leaves.length;
    if (n <= cfg.logoMaxElements) return [];
    return [
      {
        rule: 'logo-detail',
        level: 'warn',
        message: `${n} 个图元 —— 缩到 24px 时细节会糊成一团`,
        nodes: ink.leaves.map((x) => x.index),
        detail: { elements: n, max: cfg.logoMaxElements },
      },
    ];
  },
};

/** 颜色太杂 —— 小图标上多色相读不出主体 */
export const logoHues: Rule = {
  id: 'logo-hues',
  level: 'warn',
  needs: ['transform'],
  channels: ['svg'],
  scope: 'logo',
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const ink = inkOf(tree);
    if (!ink) return [];
    // 描边色也算 —— 只描边不填色的形状,颜色只在描边上
    const hues = new Set(
      ink.leaves
        .flatMap((n) => [hueOf(n.background), hueOf(n.strokeColor)])
        .filter((h): h is number => h !== null),
    );
    if (hues.size <= cfg.logoMaxHues) return [];
    return [
      {
        rule: 'logo-hues',
        level: 'warn',
        message: `${hues.size} 个色相 —— 小图标上多色相读不出主体`,
        nodes: ink.leaves.map((n) => n.index),
        detail: { hues: [...hues], max: cfg.logoMaxHues },
      },
    ];
  },
};

/** 有细到看不见的东西 —— 24px 下一根 0.6px 的线等于没有 */
export const logoFine: Rule = {
  id: 'logo-fine',
  level: 'warn',
  needs: ['transform'],
  channels: ['svg'],
  scope: 'logo',
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const ink = inkOf(tree);
    if (!ink) return [];
    const unit = Math.min(tree.canvas.width, tree.canvas.height);
    const limit = cfg.logoMinFeature * unit;
    const thin = ink.leaves.filter((n) => Math.min(n.rect.width, n.rect.height) < limit);
    if (!thin.length) return [];
    return [
      {
        rule: 'logo-fine',
        level: 'warn',
        message: `有 ${thin.length} 处细到 ${(limit / unit * 100).toFixed(1)}% 画布宽 —— 缩到 24px 就看不见了`,
        nodes: thin.map((n) => n.index),
        detail: {
          thin: thin.map((n) => ({ id: n.id, width: n.rect.width, height: n.rect.height })),
          limit,
        },
      },
    ];
  },
};

/** 笔画太细 —— 24px 下一根 1px 的线等于没有 */
export const logoStroke: Rule = {
  id: 'logo-stroke',
  level: 'warn',
  needs: ['transform'],
  channels: ['svg'],
  scope: 'logo',
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const ink = inkOf(tree);
    if (!ink) return [];
    const unit = Math.min(tree.canvas.width, tree.canvas.height);
    const limit = cfg.logoMinStroke * unit;
    const thin = ink.leaves.filter((n) => n.strokeWidth !== undefined && n.strokeWidth < limit);
    if (!thin.length) return [];
    return [
      {
        rule: 'logo-stroke',
        level: 'warn',
        message: `有 ${thin.length} 处笔画细到 ${(limit / unit * 100).toFixed(1)}% 画布宽 —— 缩到 24px 就看不见了`,
        nodes: thin.map((n) => n.index),
        detail: {
          thin: thin.map((n) => ({ id: n.id, strokeWidth: n.strokeWidth })),
          limit,
        },
      },
    ];
  },
};
