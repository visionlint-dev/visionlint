# 写自己的规则

> VisionLint 的规则集是**要长的东西**。这条文档说明怎么加。

## 契约

一条规则就是 `defineRule` 出来的对象:

```js
import { defineRule } from 'visionlint';

export default defineRule({
  id: 'safe-margin',        // 稳定名字 —— 豁免是按它匹配的,发布后别改
  level: 'warn',            // error = 信息读不到 | warn = 看着别扭 | info = 风格建议
  needs: [],                // 依赖哪些通道能力,见下
  channels: ['svg', 'dom'], // 适用哪些通道;不写就是全都适用
  run(tree, cfg) {
    return [];              // findings
  },
});
```

**`run` 必须是纯函数**:不碰 fs、不碰 npm、不读时钟、不依赖全局状态、不 import 浏览器 API。

这不是洁癖:

- 同一份规则在**终端、边缘 Worker、浏览器**里跑,结果必须一样
- 将来可能要把规则搬进 QuickJS 编成单文件二进制 —— 守了这条源码不变,不守就得重写
- 纯函数才能被测:给一组 IR,断言一组 findings

## 通道能力

`needs` 声明规则要用哪些通道能力。**通道给不了,规则会被跳过并说明原因** ——
「没跑」和「没问题」是两回事:

| 能力 | 含义 | SVG 通道 | DOM 通道 |
|---|---|---|---|
| `textMetrics` | 有真实文字度量 | ✅ | ✅ |
| `computedStyle` | 有计算样式 | ✅ | ✅ |
| `semantics` | 有 DOM 语义(button/h1/role) | ❌ | ✅ |
| `scrollers` | 能识别滚动容器 | ✅ | ✅ |
| `transform` | 坐标已解到用户空间 | ✅ | ✅ |
| `occlusion` | 有遮挡信息 | ✅ | ✅ |

## 拿到什么

`run(tree, cfg)` 里的 `tree` 是 LayoutTree:

```ts
interface LayoutTree {
  version: number;
  channel: 'svg' | 'dom';
  canvas: { width: number; height: number };
  background?: RGBA;        // 页面自己的底色
  capabilities: Capabilities;
  nodes: LayoutNode[];
}

interface LayoutNode {
  index: number;
  id: string;
  kind: 'rect' | 'path' | 'text' | 'image' | 'group'
      | 'button' | 'link' | 'heading' | 'label' | 'cell' | 'unknown';
  rect: Rect;              // 用户空间包围盒
  rects?: Rect[];          // 行盒 —— 跨行时用它,见下
  parent: number | null;
  children: number[];
  z: number;
  text?: string;           // 自身直接持有的文字
  fontSize?: number;
  color?: RGBA;
  background?: RGBA;
  position?: Position;
  display?: string;
  overflowX?: ...;
  scrollWidth?: number;
  clientWidth?: number;
  inScroller?: boolean;
  coveredBy?: number[];
  isControl?: boolean;
  sel?: string;            // CSS 选择器串
  path?: string;           // 祖先下标链
}
```

**重叠判定要用 `rects`(行盒),不是 `rect`。** inline 元素换行后 `rect` 是各行盒的
并集 —— 一条横跨整行的空带子,别的文字待在里头却没碰到它。

## 返回什么

一条 finding:

```ts
{
  rule: 'safe-margin',      // 规则 id
  level: 'warn',
  message: '「标题」离画布边只有 8px',   // 人读的一句
  nodes: [12],              // 涉及的节点下标
  detail: { closest: 8 },   // 证据:数字,给人看也给机器看
  guidelines: [             // 要画的辅助线(可选)
    { kind: 'outline', rect: {...}, color: 'bad' },
  ],
}
```

辅助线的种类:`line`(基准线)、`ruler`(量偏差的标尺,带标签)、`label`、`outline`(圈住
出问题的元素)、`grid`(网格线)、`path`(自由形状,黄金螺旋那种)。

颜色语义:**绿 = 对齐基准,红 = 出问题,灰 = 中性**。别用绿色表示别的意思。

## 阈值

**阈值不许硬编码在规则里。** 加到 `RuleConfig`(见 `src/ir.ts`),默认值在
`src/config.ts`。用户可以用 `--config` 覆盖。

```js
const margin = cfg.safeMargin ?? 16;
```

## 怎么加载

```sh
vlint check ./design.svg --rules ./my-rules
```

`--rules` 指向一个目录,里面每个 `.mjs` / `.js` 文件都会被 import。模块可以:

- `export default` 一条规则
- `export default` 一组规则(数组)
- `export const rules = [...]`

## 例子

`examples/rules/safe-margin.mjs` —— 检查文字离画布边是不是太近。完整的、可直接改的例子。

## 测它

规则是纯函数,所以测它就是:给一组 IR,断言一组 findings。

```js
import { lint, makeConfig } from 'visionlint';

const tree = { /* 一棵树 */ };
const report = lint(tree, makeConfig(), 'x.svg', { extraRules: [myRule] });
assert.equal(report.findings.length, 1);
```

内置规则的测试在 `packages/visionlint/test/`。
