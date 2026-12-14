/**
 * LayoutTree IR — the only contract between collection and judging.
 *
 * This file must stay in lockstep with `specs/ir.md` in the design repo.
 * Adding a required field means bumping IR_VERSION.
 */

export const IR_VERSION = 3;

/** What a channel can tell us. Rules declare what they need. */
export interface Capabilities {
  /** real text metrics, measured rather than guessed */
  textMetrics: boolean;
  /** computed styles: color, font-size, line-height */
  computedStyle: boolean;
  /** DOM semantics: button, link, heading, role */
  semantics: boolean;
  /** can recognise scroll containers */
  scrollers: boolean;
  /** coordinates already resolved into user space */
  transform: boolean;
  /** stacking and occlusion: which fixed panel covers what */
  occlusion: boolean;
}

export type Channel = 'svg' | 'dom';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

export type NodeKind =
  | 'rect'
  | 'path'
  | 'text'
  | 'image'
  | 'group'
  | 'button'
  | 'link'
  | 'heading'
  | 'label'
  | 'cell'
  | 'unknown';

export type Position = 'static' | 'relative' | 'absolute' | 'fixed' | 'sticky';

export interface LayoutNode {
  index: number;
  /** stable identifier: SVG id attribute, or a synthesised path for DOM */
  id: string;
  kind: NodeKind;
  /** user-space bounding box. The SVG channel includes stroke */
  rect: Rect;
  /**
   * Line boxes, when the element is split across lines.
   *
   * An inline element that wraps has a bounding box covering the union of
   * its lines — a wide empty band that other text can sit inside without
   * ever touching it. Overlap checks use these instead.
   */
  rects?: Rect[];
  parent: number | null;
  children: number[];
  /** document order, used for stable sorting */
  z: number;

  // optional — presence depends on channel capabilities
  /** text held directly by this node, not aggregated from descendants */
  text?: string;
  fontSize?: number;
  fontWeight?: number;
  color?: RGBA;
  background?: RGBA;
  opacity?: number;
  position?: Position;
  display?: string;
  overflowX?: 'visible' | 'hidden' | 'clip' | 'auto' | 'scroll';
  /** text-overflow —— 省略号是设计,不是「被切了」 */
  textOverflow?: 'clip' | 'ellipsis';
  scrollWidth?: number;
  clientWidth?: number;
  /** scrollWidth > clientWidth + 2 */
  truncated?: boolean;
  /** an ancestor is a horizontal scroll container */
  inScroller?: boolean;
  /** nodes of fixed panels that cover this one */
  coveredBy?: number[];
  /** looks clickable */
  clickable?: boolean;
  /** semantically an interactive control */
  isControl?: boolean;
  /**
   * 可访问名(简算):aria-label → aria-labelledby → 文本内容。
   * 空的名字 = 读屏软件读不出这是什么 —— 真缺陷。
   */
  accName?: string;
  /** 表单控件有 label(或 aria-label / 被 label 包着) */
  labelled?: boolean;
  /** 这个控件是表单控件(input / select / textarea) */
  isField?: boolean;
  /** 描边宽度(用户空间)。SVG 通道才有 —— 图标那族规则靠它判「细到看不见」 */
  strokeWidth?: number;
  /** 描边颜色。只描边不填色的形状,颜色在这里 */
  strokeColor?: RGBA;
  /** CSS selector string (DOM channel) */
  sel?: string;
  /** synthesised path, for locating things in a report (DOM channel) */
  path?: string;
}

export interface LayoutTree {
  version: number;
  channel: Channel;
  canvas: { width: number; height: number };
  /**
   * The page's own background, when there is one.
   *
   * It is set on <body> or <html>, which are not elements of the tree, so it
   * has to be carried separately — without it every piece of text looks like
   * it is floating on nothing.
   */
  background?: RGBA;
  /**
   * 页面级的东西 —— 不在元素树里,是整个文档的属性。
   * 搜索引擎先看这些(title / description / canonical),它们缺了,
   * 页面再好看也进不了结果。
   */
  doc?: {
    title?: string;
    description?: string;
    canonical?: string;
    lang?: string;
    /** robots meta —— noindex 的页面不用 canonical 那些 */
    robots?: string;
    viewport?: string;
    /** 分享卡片那一套 */
    og?: {
      title?: string;
      description?: string;
      image?: string;
      type?: string;
      url?: string;
      imageWidth?: string;
      imageHeight?: string;
    };
    twitter?: { card?: string; title?: string; image?: string };
    /** 第一段 JSON-LD:解得开吗、有没有 @type */
    jsonLd?: { ok: boolean; type?: string; name?: string; context?: string; error?: string };
    /** 标题层级:一个页面该只有一个 h1 */
    h1?: { count: number; text?: string };
    /** 多语言版本 */
    hreflang?: Array<{ lang?: string; href?: string }>;
  };
  capabilities: Capabilities;
  nodes: LayoutNode[];
}

export type Level = 'error' | 'warn' | 'info';

export interface Finding {
  rule: string;
  level: Level;
  /** one human-readable sentence */
  message: string;
  /** node indices involved */
  nodes: number[];
  /** evidence for humans and machines alike */
  detail?: Record<string, unknown>;
  /** the guidelines to draw */
  guidelines?: Guideline[];
}

export type Guideline =
  | {
      kind: 'line';
      axis: 'x' | 'y';
      pos: number;
      from: number;
      to: number;
      color: 'ok' | 'bad' | 'neutral';
      dash?: boolean;
    }
  | { kind: 'ruler'; axis: 'x' | 'y'; from: number; to: number; at: number; label: string }
  | { kind: 'label'; x: number; y: number; text: string; color: 'ok' | 'bad' | 'neutral' }
  | { kind: 'outline'; rect: Rect; color: 'ok' | 'bad' | 'neutral' }
  | { kind: 'grid'; axis: 'x' | 'y'; pos: number }
  /** 一条自由形状的路径(黄金螺旋之类) */
  | { kind: 'path'; d: string; color: 'ok' | 'bad' | 'neutral'; width?: number };

/**
 * 规则属于哪一族。
 *
 * `layout` 是版面那套(对齐、网格、溢出……)—— 给网页与设计稿看。
 * `logo` 是图标那套(占多大、摆正没、细节多不多……)—— 给小图标看。
 *
 * 两族不能混:拿版面那套去量一个 24×24 的图标,满屏都是
 * 「偏离 8px 网格 1.8px」这种废话 —— 规则没错,对象不对。
 */
export type Scope = 'layout' | 'logo';

/** A rule is a pure function. No fs, no npm, no clock, no globals. */
export interface Rule {
  id: string;
  level: Level;
  /** channel capabilities this rule relies on */
  needs: (keyof Capabilities)[];
  /** channels this rule applies to. Omit for "all channels" */
  channels?: Channel[];
  /** 哪一族,默认 layout */
  scope?: Scope;
  run(tree: LayoutTree, cfg: RuleConfig): Finding[];
}

export interface RuleConfig {
  // overlap
  overlapMinRatio: number;
  overlapEpsilon: number;
  // overflow
  overflowEpsilon: number;
  overflowMinWidth: number;
  // truncated
  truncateEpsilon: number;
  // tiny
  minFontSize: number;
  // tap
  minTapSize: number;
  // align
  alignGroupMin: number;
  alignModeRatio: number;
  alignTolerance: number;
  // jump
  fontJumpRatio: number;
  // hues
  maxHues: number;
  hueGrayRange: number;
  // grid
  gridUnit: number;
  gridToleranceRatio: number;
  gridCheckSize: boolean;

  // colour balance
  colorMinShare: number;
  colorDominantMin: number;
  colorMaxKinds: number;
  // safe margin (the example rule ships with the docs)
  safeMargin: number;
  // contrast
  contrastMinNormal: number;
  contrastMinLarge: number;
  contrastLargeSize: number;
  contrastLargeBoldSize: number;

  // logo 规则(图标审美)—— 都是画布的比例,不是绝对像素
  /** 图形至少要占画布的几成(最大边),太小就认不出了 */
  logoMinFill: number;
  /** 出画布多少算越界(画布最小边的倍数) */
  logoBleedEpsilon: number;
  /** 主体偏离画布中心多少算没摆正(画布最小边的倍数) */
  logoCenterTol: number;
  /** 图元数上限 */
  logoMaxElements: number;
  /** 色相数上限 */
  logoMaxHues: number;
  /** 最小特征(画布最小边的倍数)—— 比这更细的等于看不见 */
  logoMinFeature: number;
  /** 最小笔画宽度(画布最小边的倍数)—— 比这更细的线等于没有 */
  logoMinStroke: number;
  /** 按多大的尺寸来判(px)。图标会用在不同大小上 —— 24px 的列表里糊的东西,48px 的图里清清楚楚。 */
  logoAtSize: number;

  /** 跑哪一族规则:版面(layout)还是图标(logo) */
  scope: Scope;

}

export interface LintReport {
  version: number;
  channel: Channel;
  file: string;
  /**
   * Which engine produced the numbers.
   *
   * Two machines on different browser versions can legitimately disagree; this
   * is how you tell that apart from a rule change.
   */
  engine?: { browser?: string };
  canvas: { width: number; height: number };
  findings: Finding[];
  skipped: { rule: string; reason: string }[];
}
