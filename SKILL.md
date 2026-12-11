---
name: visionlint
description: Deterministic layout checks and SVG guidelines for design files and web pages. Use when checking a .svg design, auditing a page or landing page for layout problems (overlap, overflow, misalignment, tiny text, small tap targets), or when you need exact geometry instead of guessing from a screenshot.
---

# VisionLint:量,别猜

**你看不到像素。拿尺子。**

视觉模型能看版面,但看不出几何。一个模型说"左边好像歪了",你无从知道是 3.5px 还是
35px,也不知道歪的是哪两个元素。**凡是能量出来的事,就别让模型猜。**

## 什么时候用

- 要检查一个 `.svg` 设计稿的排版(对齐、网格、溢出、重叠)
- 要审一个网页/落地页的版面(文字被切、压在一起、超出屏幕、点击区太小)
- 要给视觉模型喂一张"带刻度的图",而不是让它自己目测

**什么时候不用**:主观风格判断(这页空不空、颜色协不协调)—— 那是评审的事,不是 lint 的事。
像素回归(跟上次部署的截图比)—— 那是 CI 截图的事。

## 命令

```sh
npm i -g visionlint          # 或 npx visionlint
vlint check <输入>           # .svg / .html / https://网址
vlint check <输入> --json    # 机器可读
vlint overlay <输入> --out overlay.svg
vlint rules
```

`--json` 的每条 finding 带:`rule`、`level`、`message`、`nodes`(节点下标)、
`detail`(量出来的证据)、`guidelines`(要画的辅助线)。**这些下标可以直接用来改代码。**

## 三级严重度

| 级别 | 意思 | 例子 |
|---|---|---|
| `error` | 信息读不到 | 两段文字压在一起、元素超出屏幕、文字被切 |
| `warn` | 看着别扭 | 同组没对齐、点击区太小、字太小 |
| `info` | 风格建议 | 字号层级跳跃、一屏色相太多 |

**默认只在 `error` 时退出码为 1。** CI 里要卡 `warn` 就加 `--fail-on warn`。

## 误报怎么办

这类工具的死穴是误报。**确实是设计的,就加进豁免配置**,别去改规则:

```json
{ "ignore": [{ "rule": "tap", "selector": ".gh-link" }] }
```

```sh
vlint check <输入> --config visionlint.config.json
```

豁免匹配三个条件全满足:rule 相等 ∧ (urls 缺省 或 url 含其一) ∧ (selector 缺省 或 命中)。

## 检查网页需要浏览器

用**版本钉住的 Chromium**,否则结果随你机器上的 Chrome 版本变:

```sh
npx playwright install chromium
```

指定别的浏览器:`--chrome /path/to/chrome`。

## 给视觉模型用

```sh
vlint overlay design.svg --for-ai --out merged.svg
```

把辅助线**并进设计稿**(画在最上层,底下垫一圈半透明白色光晕,任何底色上都看得见),
产出一张"带刻度的图"喂给模型。

## 判断输出的时候

- **`skipped` 里的规则是没跑的,不是通过了。** 通道能力不足时规则会被跳过并说明原因
  (比如 SVG 通道没有 DOM 语义,`tap` 就跑不了)。**别把"没跑"当成"没问题"。**
- **坐标都在用户空间**(SVG 的 viewBox 空间 / 页面视口空间),不是设备像素。
- 报告里出现 `元素#123` 说明那个元素没有 id 也没有文字 —— 用 `nodes` 下标定位。
- **JSON 里的 `engine.browser` 是跑出这些数的浏览器版本。** 两台机器结果不一样时先看这个 ——
  可能是引擎版本不同,不是规则变了。

## 更多

- 规则定义与容差:[`docs/specs/rules.md`](docs/specs/rules.md)
- IR 契约(采集层与判定层之间):[`docs/specs/ir.md`](docs/specs/ir.md)
