# 规则规格(v0.1)

> 2026-12-11 定。**这是规则母版** —— 公开仓 `docs/specs/rules.md` 由
> `scripts/promote-specs.mjs` 同步而来。改规则先改这里。

## 通用约定

- 规则 = 纯函数 `(tree, cfg) => Finding[]`。不碰 fs / npm / 时钟 / 全局状态。
- 阈值**全部**来自 `cfg`,不硬编码。`cfg` 由配置文件 + CLI 参数合成。
- 能力不足 → 该规则 **skipped 并说明**,不静默通过。
- 输出顺序:findings 收集后由引擎统一全序排序(见 [IR 契约](ir.md))。

## 规则分两族

`layout` 是版面那套(对齐、网格、溢出……),`logo` 是图标那套(占多大、摆正没……)。
**两族不能混**:量图标时跑版面那套,出来的全是「偏离 8px 网格 1.8px」这种废话。

跑哪一族由 `cfg.scope` 决定(`vlint check --scope logo`)✓

## 配置项

```ts
export interface RuleConfig {
  // overlap
  overlapMinRatio: number;   // 压住对方面积的比例阈值,默认 0.12
  overlapEpsilon: number;    // 擦边忽略,默认 2 (px)
  // overflow
  overflowEpsilon: number;   // 视口容差,默认 2 (px)
  // truncated
  truncateEpsilon: number;   // scrollWidth - clientWidth 阈值,默认 2 (px)
  // tiny
  minFontSize: number;       // 默认 11 (px)
  // tap
  minTapSize: number;        // 默认 24 (px)
  // align
  alignGroupMin: number;     // 组内至少几个,默认 3
  alignModeRatio: number;    // 众数占比下限,默认 0.7
  alignTolerance: number;    // 位置容差,默认 2 (px)
  // jump
  fontJumpRatio: number;     // 字号跳跃倍数,默认 2.6
  // hues
  maxHues: number;           // 默认 5
  hueGrayRange: number;      // 灰阶色差阈值,默认 24
  // grid
  gridUnit: number;          // 默认 8 (px)
  gridToleranceRatio: number;// 默认 0.01 (unit 的比例)
  gridCheckSize: boolean;    // 默认 false

  // 配色平衡
  colorMinShare: number;      // 小于这个占比的颜色不算「看得见」
  colorDominantMin: number;   // 主色至少要占画过的面积的这么多
  colorMaxKinds: number;      // 超过这么多颜色就报
  // WCAG AA
  contrastMinNormal: number;
  contrastMinLarge: number;
  contrastLargeSize: number;
  contrastLargeBoldSize: number;

  // logo —— 阈值都是从一批真图标里量的,不是拍脑袋
  logoMinFill: number;       // 图形至少占画布的几成,默认 0.68
  logoBleedEpsilon: number;  // 出画布多少算越界,默认 0.01
  logoCenterTol: number;     // 偏离中心多少算没摆正,默认 0.08
  logoMaxElements: number;   // 图元数上限,默认 10
  logoMaxHues: number;       // 色相数上限,默认 4
  logoMinFeature: number;    // 最小形状(画布最小边的倍数),默认 0.05
  logoMinStroke: number;     // 最小笔画宽度(画布最小边的倍数),默认 0.04
  scope: Scope;              // 跑哪一族,默认 layout

}
```

## 规则

### `overlap` — error

**判定**:两个带文字的元素互相压住。

```
1. 取所有满足 text 非空且 len > 1 的节点
2. 排除 position === 'fixed'
3. 按 x 排序,扫描线剪枝:对 i,只与 j > i 且 s[j].x < s[i].right 的比较
4. 跳过:同一节点 / 互为祖先(走 parent 链) / 任一方 coveredBy 非空
5. **用行盒算交叠**:每个元素取 rects(行盒),没有就取 rect
   对 a 的每个行盒 × b 的每个行盒,取面积最大的那一对
   w = min(right)-max(x), h = min(bottom)-max(y)
   若 w <= epsilon 或 h <= epsilon → 不是交叠
6. 较小者面积 smaller = min(a 各行盒面积之和, b 各行盒面积之和)
   若 smaller > 0 且 (w*h)/smaller < overlapMinRatio → 不是交叠
7. 报:两个节点 + 交叠矩形
```

**第 5 步是关键。** 用并集框的话,一个换行的 inline 元素会得到一条横跨整行的空带子,
旁边的文字待在带子里但根本没碰到 —— 判成重叠。用行盒就不会。

**要点**:祖先关系排除是"父元素的文字里当然有子元素的文字,那不叫压着"。扫描线剪枝见
[语言选择](../story/arch/261211.language-choice-ts-core-rust-wasm/README.md)。

### `overflow` — error

```
1. 跳过 position === 'fixed'
2. 跳过 inScroller(横向滚动区里的能拖过去)
3. 若 rect.x + rect.width > 视口宽 + epsilon → 报
4. 跳过 width <= 40(太窄的元素超出多半是无意义的)
```

### `truncated` — warn

```
1. 取带文字节点
2. 若 scrollWidth > clientWidth + truncateEpsilon 且 overflowX !== 'visible' → 报
```

### `tiny` — warn

```
1. 取带文字节点
2. 若 fontSize < minFontSize → 报
```

### `tap` — warn

```
1. 取 isControl 的节点
2. 跳过 display === 'inline'(行内文字链接跟着正文走,不是触摸目标;
   WCAG 2.5.8 也把它排除了)
3. 若 width < minTapSize 或 height < minTapSize → 报
```

### `align` — warn

```
1. 分组:key = parent 下标 + kind。父为 null 的按 -1 归一组
2. 只取带文字且 len >= 2 的节点;组内元素数 < alignGroupMin → 跳过
3. 众数:统计 rect.x 的出现次数,取次数最多者(并列时取较小值,保证确定性)
4. 若 众数次数 / 组内元素数 < alignModeRatio → 跳过
5. 逐个:若 |rect.x - 众数| > alignTolerance → 报,消息带偏差值
```

**要点**:分组用(父容器 + 类型)不是全局坐标聚类 —— 后者误报爆炸。

### `jump` — info

```
1. 取所有带文字节点的 fontSize,去重,降序
2. 相邻两档:若 s[i] / s[i+1] > fontJumpRatio → 报
```

### `hues` — info

```
1. 遍历所有节点的 color
2. 解析成 RGB;max-min < hueGrayRange → 灰色系,跳过
3. 算色相,量化到 15° 一档,收集
4. 种类数 > maxHues → 报
```

### `grid` — warn

```
1. 对每个节点的 rect.x 与 rect.y:
   remainder = pos - round(pos / unit) * unit
   若 |remainder| > unit * gridToleranceRatio → 报(OffGridPosition)
2. 尺寸检查(可选,gridCheckSize 默认 false):
   对 width/height 同样计算,报 OffGridSize
   文字节点跳过尺寸检查(字体度量很少落在网格上)
```

**要点**:位置检查是主判定(与设计师直觉一致:"所有东西都从 8px 网格起")。
尺寸检查是弱信号,默认关。浮点容差必须给 —— 贝塞尔包围盒几乎不会正好等于 16.0。

### `color-60-30-10` — info

```
1. 收集每个带背景色的节点的面积(节点自身的 rect 面积)
   跳过与父节点同色的节点(同色套同色不增加颜色)
2. **占比按「画过的总面积」归一化,不是按画布。**
   空画布不是配色问题 —— 要判的是「你用的这些颜色之间怎么分」
3. 占比小于 colorMinShare 的颜色不算「看得见」
4. 最大占比 < colorDominantMin → 报「没有主色压住场面」
5. 看得见的颜色数 > colorMaxKinds → 报「颜色太多」
```

**不判「主色太重」** —— 单色是合法选择,不是缺陷。

### `contrast` — error

**只跑 DOM 通道。** 矢量设计里没有层叠,文字底下的形状是兄弟节点不是祖先,
算不出有效背景。

```
1. 有效背景:从最近的祖先往上找第一个不透明背景;半透明的往下合成;
   最底下是页面自己的底色(tree.background)
2. 找不到不透明底色 → 跳过(透明页面没有确定的背景,猜一个会给出胡话)
3. 前景色也按 alpha 合成到背景上
4. 对比度 = (L1+0.05)/(L2+0.05),L 是 WCAG 相对亮度
5. 大字阈值:字号 >= 24,或 >= 18.66 且粗体 → 要 3:1;否则要 4.5:1
6. 低于阈值 → 报
```

## 预设(不是规则)

预设不进 findings,直接画辅助线。`renderOverlay` 多收一个 `guides` 参数。

- `golden-spiral` —— 对数螺旋 r = a·e^(bθ),b = ln φ /(π/2)。
  这是设计工具里「黄金螺旋」的实际画法。
- `icon-grid` —— 10×10 单位网格,标出 20/20/30/30/60 几个关键方块。

## 豁免

```json
{ "ignore": [ { "rule": "overlap", "selector": ".carbon", "urls": ["/guide"] } ] }
```

匹配三个条件全满足:rule 相等 ∧ (urls 缺省 或 url 含其一) ∧ (selector 缺省 或 涉及节点的 sel 含它)。

**豁免是必需品,不是可选功能** —— 误报是这类工具的死穴。没有豁免的规则集没人敢用。
