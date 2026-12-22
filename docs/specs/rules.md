# 规则规格(v0.1)

> 2026-12-11 定。**这是规则母版** —— 公开仓 `docs/specs/rules.md` 由
> `scripts/promote-specs.mjs` 同步而来。改规则先改这里。

## 通用约定

- 规则 = 纯函数 `(tree, cfg) => Finding[]`。不碰 fs / npm / 时钟 / 全局状态。
- 阈值**全部**来自 `cfg`,不硬编码。`cfg` 由配置文件 + CLI 参数合成。
- 能力不足 → 该规则 **skipped 并说明**,不静默通过。
- 输出顺序:findings 收集后由引擎统一全序排序(见 [IR 契约](ir.md))。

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
}
```

## 规则

### `overlap` — error

**判定**:两个带文字的元素互相压住。

```
1. 取所有满足 text 非空且 len > 1 的节点
2. 排除 position === 'fixed'
3. 按 x 排序,扫描线剪枝:对 i,只与 j > i 且 s[j].x < s[i].right 的比较
   (同一「尺寸+方向」的合并成一条:一排 21px 高的导航链接是一个问题,不是九个)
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
1. 跳过自己或祖先里 position === 'fixed' 的节点
   (fixed 的子树不在文档流里,撑不出横向滚动 —— 关着的侧抽屉停在视口外,
   报它"超出屏幕"是误报。x-cmd.com/nameprice 的抽屉就是这么被报出来的)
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
1. 取 isControl 的节点(目标 = 触摸目标)
2. 跳过 display === 'inline'(行内文字链接跟着正文走,不是触摸目标;
   WCAG 2.5.8 也把它排除了)
3. 若 width < minTapSize 或 height < minTapSize,再看间距例外(见下):
   例外成立 → 不报
4. 否则按 (缺哪一维, 宽, 高) 聚合,一条根因一条
```

**间距例外(WCAG 2.5.8 Spacing)**:欠尺寸的目标如果摆得开,就不算缺陷 ——
以每个欠尺寸目标的包围盒为圆心画一个 24 CSS px 直径的圆,这些圆**不得**与
另一个目标(它的包围盒)相交,也不得与另一个欠尺寸目标的圆相交。

原文:「Undersized targets ... are positioned so that if a 24 CSS pixel diameter
circle is centered on the bounding box of each, the circles do not intersect
another target or the circle for another undersized target.」

**要点**:不懂这条,每个页面的页眉导航都会被报一遍 —— 23px 高的链接四周有空间,
其实是达标的。x-cmd.com/nameprice 与 x-cmd.com/iconbase 的 tap findings
都是这么消掉的。

### `align` — warn

```
1. 分组:key = parent 下标 + kind。父为 null 的按 -1 归一组
2. 只取带文字且 len >= 2 的节点;组内元素数 < alignGroupMin → 跳过
3. 跳过 display === 'inline' 的节点(位置由排版流决定,不是作者摆的)
4. 众数:统计 rect.x 的出现次数,取次数最多者(并列时取较小值,保证确定性)
5. 若 众数次数 / 组内元素数 < alignModeRatio → 跳过
6. 逐个:若 |rect.x - 众数| > alignTolerance → 报,消息带偏差值
```

**要点**:分组用(父容器 + 类型)不是全局坐标聚类 —— 后者误报爆炸。
行内元素(`display: inline`)不比:折到下一行的行内元素上边自然更低,
那是排版,不是没对齐。`inline-block` 有自己的盒子,照比。

### `align-top` — warn

同 `align`,比的是上边(rect.y)而不是左边。

行内元素同样跳过 —— x-cmd.com/nameprice/guide/taken 的
「nimbuslab 上边差 28px」就是这么消掉的:同一段里的 4 个行内 `<code>`,
3 个在第一行,1 个折到第二行。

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
1. **有效背景从元素自己开始往上找**,不是从父元素开始 ——
   文字压的是它自己那块背景。橙底深字的按钮,量的是橙底;
   只看祖先会把它算成深底深字(这是从 iconbase 上抓出来的真 bug)
2. 找到第一个不透明背景就停;半透明的往下合成;
   最底下是页面自己的底色(tree.background)
3. 找不到不透明底色 → 跳过(透明页面没有确定的背景,猜一个会给出胡话)
4. 前景色也按 alpha 合成到背景上
5. 对比度 = (L1+0.05)/(L2+0.05),L 是 WCAG 相对亮度
6. 大字阈值:字号 >= 24,或 >= 18.66 且粗体 → 要 3:1;否则要 4.5:1
7. 低于阈值 → 报
8. **同一个「前景+背景+阈值」只报一条**,元素列在 nodes 里。
   一个根因一条 —— 64 个同样灰的字不是 64 个问题,是 1 个。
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

### `a11y-name` — warn

**只跑 DOM 通道。** 读屏软件念的是**可访问名**,不是样子。

```
1. 可访问名按简算取:aria-label → aria-labelledby(查那些 id 的文字)→
   元素自己的文字 → title → 里面 img 的 alt
2. 可点的东西(a / button / role=button / role=link)名字为空 → 报
3. 真正的可访问名算法还多得多(图标按钮、兄弟节点引用……),
   简算已经能抓住「这个名字真的没有」这种硬缺陷
```

### `a11y-field` — warn

**只跑 DOM 通道。**

```
1. input / select / textarea 算表单控件
2. 有 label 就放过:for= 指向它、被 label 包着、aria-label、aria-labelledby
3. 都没有 → 报 —— 读屏只会念「编辑」,用户不知道那是搜图标还是写 id
```

### `page-title` / `page-description` / `page-canonical` / `page-lang` — warn

**只跑 DOM 通道。** 这些不是元素,是**整个文档的属性**。

```
1. title / meta description / link[rel=canonical] / html[lang] —— 缺哪个报哪个
2. **robots:noindex 的页面一律放过** —— 它本来就不要进索引,
   那些搜索引擎用的家什对它没意义
3. 一条一件:缺什么说什么,别揉成一条「SEO 不合格」
```

### `seo-title` / `seo-description` — warn

**只跑 DOM 通道。**

```
1. **在不在不归这里管** —— 缺 title / 摘要由 `page` 那一族报(见上)。
   一个根因一条:同一句话不报两遍
2. **长度**:标题 6~70 个字符、摘要 30~200 个 —— 短了没信息,长了结果页放不下
3. noindex 的页面一律放过
```

### `seo-canonical` — warn

**只跑 DOM 通道。**

```
1. canonical 在不在由 `page-canonical` 报(见上)
2. 是不是绝对地址 —— 相对地址搜索引擎要自己猜域名
3. noindex 的页面放过
```

### `seo-social` — warn

**只跑 DOM 通道。**

```
1. og:title / og:description / og:image / og:url 齐不齐;twitter:card 在不在
2. **og:image 是 SVG 就报** —— 分享平台不渲染 SVG,卡片是空的
3. noindex 的页面放过
```

### `seo-jsonld` — warn

**只跑 DOM 通道。**

```
1. 有没有 JSON-LD
2. 解不解得开(解不开就是一段死文本,搜索引擎当没看见)
3. 有没有 @type
```

### `seo-heading` — warn

**只跑 DOM 通道。**

```
1. 有没有 h1 —— 主题是什么,机器只能猜
2. 是不是只有一个 —— 主题不止一个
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

