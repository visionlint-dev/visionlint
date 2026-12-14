# IR 契约:LayoutTree

> 2026-12-11 定。**这是采集层与判定层之间的唯一契约。** 公开仓 `packages/visionlint/src/ir.ts` 的类型定义
> 必须与本文逐字对齐;改这里就要同步改那里,并升 `version`。

## 为什么要有 IR

两个采集通道(SVG / HTML)知道的东西不一样,判定必须同一套。IR 就是那个"不一样"能装下的地方。

- 采集器只吐事实,不下判断
- 规则只认 IR,不知道浏览器、不知道 usvg、不知道文件

## 版本

`version: 3`。**任何字段的增删改都升版本。** 采集器与规则集按 version 对齐。

## 类型

```ts
export const IR_VERSION = 3;

/** 通道能力。规则按 needs 声明依赖,能力不足则跳过并说明。 */
export interface Capabilities {
  /** 有真实文字度量(文字框是量出来的,不是估的) */
  textMetrics: boolean;
  /** 有计算样式(颜色、字号、行高) */
  computedStyle: boolean;
  /** 有 DOM 语义(button / heading / link / role) */
  semantics: boolean;
  /** 能识别横向滚动容器 */
  scrollers: boolean;
  /** 坐标已解算到用户空间(变换已应用) */
  transform: boolean;
  /** 有层叠与遮挡信息(fixed 面板盖住了谁) */
  occlusion: boolean;
}

export type Channel = 'svg' | 'dom';

export interface Rect {
  x: number; y: number; width: number; height: number;
}

export interface RGBA { r: number; g: number; b: number; a: number; }

export type NodeKind =
  | 'rect' | 'path' | 'text' | 'image' | 'group'
  | 'button' | 'link' | 'heading' | 'label' | 'cell' | 'unknown';

export type Position = 'static' | 'relative' | 'absolute' | 'fixed' | 'sticky';

export interface LayoutNode {
  /** 在 tree.nodes 里的下标 */
  index: number;
  /** 稳定标识。SVG 用 id 属性;DOM 用合成的路径串 */
  id: string;
  kind: NodeKind;
  /** 用户空间包围盒。SVG 通道含描边 */
  rect: Rect;
  /**
   * 行盒 —— 元素跨行时才有。
   *
   * inline 元素换行后,getBoundingClientRect 给的是各行盒的**并集**:一条又宽又空的
   * 带子,别的文字可以待在里头却根本没碰到它。用并集判重叠,「文字挨着文字」会被
   * 判成「文字压着文字」。所以重叠判定用行盒。
   */
  rects?: Rect[];
  /** 父节点下标,根为 null */
  parent: number | null;
  /** 子节点下标 */
  children: number[];
  /** 文档序。同层级的稳定次序,用于排序与去平局 */
  z: number;

  // ——— 可选字段:通道能力决定有没有 ———
  /** 自身直接持有的文本(不是后代聚合来的) */
  text?: string;
  fontSize?: number;
  fontWeight?: number;
  color?: RGBA;
  background?: RGBA;
  opacity?: number;
  position?: Position;
  display?: string;
  overflowX?: 'visible' | 'hidden' | 'clip' | 'auto' | 'scroll';
  scrollWidth?: number;
  clientWidth?: number;
  /** scrollWidth > clientWidth + 2 */
  truncated?: boolean;
  /** 祖先链里有横向滚动容器 */
  inScroller?: boolean;
  /** 被哪些 fixed 面板盖住(节点下标) */
  coveredBy?: number[];
  /** 看起来可点 */
  clickable?: boolean;
  /** 语义上的交互控件 */
  isControl?: boolean;
  /** 可访问名(简算):aria-label → aria-labelledby → 文本内容 */
  accName?: string;
  /** 表单控件有 label */
  labelled?: boolean;
  /** 这个控件是表单控件 */
  isField?: boolean;
  /** text-overflow —— 省略号是设计,不是「被切了」 */
  textOverflow?: 'clip' | 'ellipsis';
  /** CSS 选择器串(DOM 通道) */
  sel?: string;
  /** 合成路径串,便于在报告里定位(DOM 通道) */
  path?: string;
}

export interface LayoutTree {
  version: number;
  /** 页面级的东西:title / description / canonical / lang / robots */
  doc?: {
    title?: string;
    description?: string;
    canonical?: string;
    lang?: string;
    robots?: string;
    viewport?: string;
    /** 分享卡片那一套 */
    og?: Record<string, string | undefined>;
    twitter?: Record<string, string | undefined>;
    /** 第一段 JSON-LD:解得开吗、有没有 @type */
    jsonLd?: { ok: boolean; type?: string; name?: string; context?: string; error?: string };
    /** 标题层级:一个页面该只有一个 h1 */
    h1?: { count: number; text?: string };
    /** 多语言版本 */
    hreflang?: Array<{ lang?: string; href?: string }>;
  };
  channel: Channel;
  /** 用户空间画布尺寸 */
  canvas: { width: number; height: number };
  /**
   * 页面自己的底色。
   *
   * 它设在 <body> 或 <html> 上,而这两个不是树的节点,所以要单独带。
   * 没有它,每段文字都像浮在空气里 —— 对比度判定会全部跳过。
   */
  background?: RGBA;
  capabilities: Capabilities;
  nodes: LayoutNode[];
}

export type Level = 'error' | 'warn' | 'info';

export interface Finding {
  /** 规则 id */
  rule: string;
  level: Level;
  /** 人读的一句话 */
  message: string;
  /** 涉及的节点下标 */
  nodes: number[];
  /** 证据(数字、矩形等),给人看也给机器看 */
  detail?: Record<string, unknown>;
  /** 要画的辅助线 */
  guidelines?: Guideline[];
}

export type Guideline =
  /** 一条线。axis=x 是竖线(pos 是 x 坐标),axis=y 是横线 */
  | { kind: 'line'; axis: 'x' | 'y'; pos: number; from: number; to: number;
      color: 'ok' | 'bad' | 'neutral'; dash?: boolean }
  /** 一把量偏差的标尺,带标签 */
  | { kind: 'ruler'; axis: 'x' | 'y'; from: number; to: number; at: number; label: string }
  /** 一个文字标签 */
  | { kind: 'label'; x: number; y: number; text: string; color: 'ok' | 'bad' | 'neutral' }
  /** 圈住一个出问题的元素 */
  | { kind: 'outline'; rect: Rect; color: 'ok' | 'bad' | 'neutral' }
  /** 网格线 */
  | { kind: 'grid'; axis: 'x' | 'y'; pos: number };
```

## 规则契约

```ts
export interface Rule {
  id: string;
  level: Level;
  /** 依赖哪些通道能力。能力不足 → skipped */
  needs: (keyof Capabilities)[];
  run(tree: LayoutTree, cfg: RuleConfig): Finding[];
}
```

**规则必须是纯函数**:不碰 fs、不碰 npm、不读时钟、不依赖全局状态、不 import 浏览器 API。
(理由见 [语言选择](../story/arch/261211.language-choice-ts-core-rust-wasm/README.md))

## 判定结果的形状

```ts
export interface LintReport {
  version: number;
  channel: Channel;
  file: string;
  canvas: { width: number; height: number };
  findings: Finding[];          // 已全序排序
  skipped: { rule: string; reason: string }[];
}
```

**排序是全序且确定的**:先按 level(error→warn→info),再按 rule id,再按 nodes[0],
再按 message 字典序。同一输入必须逐字节可复现。

## 采集器要满足的约定

### SVG 通道(`crates/visionlint-svg-core`)

- 坐标一律**用户空间**(viewBox 空间),不是画布像素空间
- 包围盒**含描边**
- 文字用**自带字体**度量 —— 缺字体时**不许把 `<text>` 整个丢掉**,也不许退化成零尺寸框
  (丢掉会让"文字溢出"这类检查静默失效)
- 输出 JSON,与本文字段逐字对应

### DOM 通道(`packages/visionlint/src/probe`)

- 一次采集全部度量,不要一条规则开一次 CDP 往返
- 祖先关系用 parent 下标表达,不用路径字符串
- 应用专有知识(如"哪个面板算遮盖")**从配置进,不许硬编码在探针里**
- **行盒要用 `getClientRects()`,不是 `getBoundingClientRect()`** —— 见上面 `rects` 的说明
- 探针是页内 JS,输出 JSON

探针配置(`config.probe`):

```json
{
  "probe": {
    "panelSelectors": ["#panel.on"],
    "offCanvasSelectors": ["#panel"]
  }
}
```

- `panelSelectors` —— 视作**浮层面板**的元素。开着的抽屉盖住下面的内容,那是设计不是 bug。
- `offCanvasSelectors` —— **关闭时停在视口外**的容器(侧抽屉、轮播)。停在视口外时,
  它的子树整个跳过。"关着的抽屉停在屏幕右边"不是版面错误。

这两条都是几何判据,不是"引擎知道某个应用的面板"。

## 坐标口径对照(踩过的坑)

| 坑 | 结论 |
|---|---|
| `abs_bounding_box()` 是画布像素空间,不是用户空间 | 用 `abs_transform()` 反推缩放,一切归一到用户空间 |
| `bounding_box()` 不含描边 | 用含描边的那版 |
| 缺字体时 `<text>` 被整个丢掉 | 自带字体 + 自写 resolver,永远返回一个字体 |
| `tiny_skia_path::Rect` 字段私有 | 自己定义 Rect(本文的 Rect) |
| inline 元素换行后 bbox 是行盒的并集 | 重叠判定改用 `getClientRects()` 的行盒 |
| `body` / `html` 不在 `body *` 的采集范围里 | 页面底色单独采,放进 `tree.background` |
| off-canvas 过滤后下标会错位 | **先过滤再编号** —— 否则 parent 全指向错的节点 |
