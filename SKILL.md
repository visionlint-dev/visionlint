---
name: visionlint
description: Deterministic layout checks and SVG guidelines for design files and web pages. Use when checking a .svg design, auditing a page or landing page for layout problems (overlap, overflow, misalignment, tiny text, small tap targets, low contrast), producing red/green guideline overlays for a vision model, or when you need exact geometry instead of guessing from a screenshot.
---

# VisionLint:量,别猜

**你看不到像素。拿尺子。**

视觉模型能看版面,但看不出几何。一个模型说「左边好像歪了」,你无从知道是 3.5px 还是 35px,
也不知道歪的是哪两个元素。**凡是能量出来的事,就别让模型猜。**

## 什么时候用

- 要检查一个 `.svg` 设计稿的排版(对齐、网格、溢出、重叠)
- 要审一个网页/落地页的版面(文字被切、压在一起、超出屏幕、点击区太小、对比度不够)
- 要给视觉模型喂一张"带刻度的图",而不是让它自己目测

**什么时候不用**:主观风格判断(这页空不空、颜色协不协调)—— 那是评审的事,不是 lint 的事。
像素回归(跟上次部署的截图比)—— 那是 CI 截图的事。

## 三分钟上手

```sh
npm i -g visionlint              # 提供 vlint 与 visionlint 两个命令
vlint check ./design.svg         # 量一个矢量稿
vlint check https://example.com # 量一个网页
vlint check ./design.svg --json  # 机器可读
```

检查网页需要一个浏览器 —— **系统 Chrome 就够**(`--chrome` 可以指定别的)。

想先看看长什么样:x-cmd.com/visionlint/playground —— 拖个 SVG 进去当场出辅助线。

## 两条通道,一套规则

| 输入 | 怎么量 |
|---|---|
| `.svg` | usvg(Rust 编的 wasm):精确包围盒、变换、描边、自带字体 |
| `.html` / 网址 | 无头 Chrome(CDP):getBoundingClientRect + getComputedStyle + 语义 |

两边吐同一份 **LayoutTree IR**,所以同一个问题不会因为输入格式不同而得出两个结论。

## 三级严重度

| 级别 | 意思 | 例子 |
|---|---|---|
| `error` | 信息读不到 | 两段文字压在一起、元素超出屏幕、文字被切、对比度不够 |
| `warn` | 看着别扭 | 同组没对齐、点击区太小、字太小 |
| `info` | 风格建议 | 字号层级跳跃、一屏色相太多 |

退出码:`0` 通过 / `1` 达到 `--fail-on` 阈值(默认 error)/ `2` 出错 / `3` 用法错。
CI 里要卡 warn 就加 `--fail-on warn`。

## 读输出的三条规矩

1. **`skipped` 里的规则是**没跑的**,不是通过了。** 通道能力不足时规则会被跳过并说明原因
   (SVG 通道没有 DOM 语义,`tap` 就跑不了;SVG 通道没有层叠,`contrast` 就跑不了)。
   **别把「没跑」当成「没问题」。**
2. **坐标都在用户空间**(SVG 的 viewBox 空间 / 页面视口空间),不是设备像素。
   `nodes` 里的下标可以直接用来定位。
3. **JSON 里的 `engine.browser` 是跑出这些数的浏览器版本。** 两台机器结果不一样时先看它 ——
   可能是引擎变了,不是规则变了。

## 写成 issue 报告

```sh
vlint report https://example.com --report ./report
```

一份报告 = `report.md`(每条 finding 带量出来的数字、涉及的元素清单)+ 每条一张示意图
(问题所在位置的截图,红框标的就是问题)+ `findings.json`(机器读)。

**报告只提问题,不给改法** —— 改不改、怎么改,由读报告的人决定。判定某条是取舍而不是缺陷,
写进项目的已知例外,它就不会再报:

`.x-cmd/visionlint/known-exceptions.json`

```json
{ "exclude": [ { "pages": ["/example/"], "rules": ["contrast"], "note": "为什么接受" } ] }
```

图会自己检查:空白的、或者裁不到红框的,不写进报告 —— **宁可没有图,不要一张空图**。

## 误报怎么办

这类工具的死穴是误报。**确实是设计的,就加进豁免配置**,别去改规则:

```json
{
  "probe": {
    "panelSelectors": ["#panel.on"],
    "offCanvasSelectors": ["#panel"]
  },
  "ignore": [
    { "rule": "tap", "selector": ".gh-link" },
    { "rule": "overlap", "selector": ".carbon-text", "urls": ["/guide"] }
  ]
}
```

```sh
vlint check https://example.com --config visionlint.config.json
```

豁免匹配三个条件全满足:rule 相等 ∧ (urls 缺省 或 url 含其一) ∧ (selector 缺省 或 命中)。

## 给视觉模型用

```sh
vlint overlay design.svg --for-ai --out merged.svg
```

辅助线**并进设计稿**(画在最上层,底下垫一圈半透明白色光晕,任何底色上都看得见),
产出一张"带刻度的图"喂给模型。

## 辅助线预设

预设不是规则 —— 规则挑毛病,预设给你看该看的地方:

```sh
vlint overlay design.svg --preset golden-spiral --out spiral.svg
vlint overlay design.svg --preset icon-grid --out grid.svg
```

## 一批图标里「两枚像不像」

```sh
vlint alike ./icons --at 24
```

几何那几条管的是**单枚**图标;这一条管的是**两枚之间** —— 同一分类里两枚几乎一样,
用户分不出哪个是哪个。先栅格化到目标尺寸,再比颜色与两种结构,三个都高才算像。
同一子目录是一组,只比组内的两枚。

报出来的是**给人看的清单**,不是判决 —— 「去看看这一对」,改不改由人决定。
门槛默认 0.90(挑出的是「分不出来」那几对),`--threshold 0.85` 可以捞得更全。

## 写自己的规则

```js
import { defineRule } from 'visionlint';

export default defineRule({
  id: 'my-rule',
  level: 'warn',
  needs: [],          // 依赖哪些通道能力
  channels: ['svg'],  // 适用哪些通道
  run(tree, cfg) { return []; },
});
```

```sh
vlint check design.svg --rules ./my-rules
```

**规则必须是纯函数** —— 不碰 fs / npm / 时钟 / 全局状态。这样同一份规则在终端、边缘、
浏览器里跑出来一样,将来也能原样搬进单文件二进制。

详细说明:[`docs/rules.md`](https://github.com/visionlint-dev/visionlint/blob/main/docs/rules.md)

## 中文字体

内置字体覆盖拉丁 + GB2312 一级字表(3755 个常用汉字),中文稿子开箱就能量准。
要换:`--font /path/to/YourFont.ttf`。

## 更多

- 规则定义与容差:`docs/specs/rules.md`
- IR 契约(采集层与判定层之间):`docs/specs/ir.md`
- 仓库:https://github.com/visionlint-dev/visionlint
- 站点:x-cmd.com/visionlint
