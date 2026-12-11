# VisionLint

> **Give AI eyes with rulers** — 确定性 SVG 辅助线与版面检查，给多模态设计 Agent 用。

视觉模型能"看"版面，但**看不准几何**：它会说"左边好像有点歪"，却不知道歪 3.5px 还是 35px，
也不知道歪的是哪两个元素。VisionLint 把这件事从模型的负担里拿走。

```
设计稿 ─► 确定性几何预处理 ─► 带红绿参考线的图 ─► VLM 审美评审 ─► 修复指令
        (Rust/TS,逐字节可复现)    (VLM 只需看,不用算)
```

**别用图像识别做客观判定。** 浏览器已经算好了每个元素的盒子与每个计算样式 —— 零误报、
不用训练、跑得飞快。图像识别只在两件事上划算:① 像素回归 ② 主观风格判断。
**那两件是评审的事,不是 lint 的事。**

---

## 装

```sh
npm i -g visionlint        # 提供 vlint 与 visionlint 两个命令
npx visionlint check ./design.svg
```

检查网页需要一个浏览器 —— **系统 Chrome 就够**（`CHROME_PATH` 可以指定别的）。

只有在 **CI 里做回归对比** 时才需要版本钉住的 Chromium：同一份代码隔天跑，
浏览器升级了结果就会变，分不清是页面改了还是引擎变了。

```sh
npx playwright install chromium   # 可选
```

## 用

```sh
vlint check ./design.svg                       # 矢量稿
vlint check ./landing.html                     # 本地页面
vlint check https://example.com               # 线上网页
vlint check ./design.svg --json                # 机器可读
vlint overlay ./design.svg --out overlay.svg   # 只出辅助线
vlint overlay ./design.svg --for-ai --out merged.svg   # 辅助线并进设计稿,给视觉模型看
vlint rules                                    # 列出规则
```

输出分三级:**error = 信息读不到**(重叠、溢出、截断)、**warn = 看着别扭**(没对齐、点击区小、
字太小)、**info = 风格建议**(字号跳跃、色相太多)。

退出码:`0` 通过 / `1` 达到 `--fail-on` 阈值 / `2` 出错 / `3` 用法错。

## 两条通道,一套判定

| 输入 | 怎么量 | 谁在量 |
|---|---|---|
| `.svg` | usvg 精确包围盒、变换、描边、自带字体 | Rust 编的 wasm 模块 |
| `.html` / 网址 | `getBoundingClientRect` + `getComputedStyle` + 语义 | 无头 Chrome(CDP) |

两个通道吐同一份 **LayoutTree IR**,规则只有一套。详见 [`specs/ir.md`](docs/specs/ir.md)。

## 误报是这类工具的死穴

所以**每条规则都得能豁免**,而且豁免是数据不是代码:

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

现成的例子在 [`examples/nameprice.json`](examples/nameprice.json)。

## 规则

| id | 级别 | 说什么 |
|---|---|---|
| `overlap` | error | 两段文字压在一起 |
| `overflow` | error | 元素超出屏幕 |
| `truncated` | warn | 文字被切了 |
| `tiny` | warn | 字太小 |
| `tap` | warn | 可点区域不够大 |
| `align` / `align-top` | warn | 同组元素没对齐 |
| `grid` | warn | 位置不落在基准网格上(SVG 通道) |
| `jump` | info | 字号层级跳跃 |
| `hues` | info | 一屏色相太多 |

判定式与容差见 [`docs/specs/rules.md`](docs/specs/rules.md)。

## 确定性

同一份输入必须逐字节产出同一份辅助线:没有时间戳、没有随机数、没有版本号;
浮点统一格式化;findings 全序排序;输出路径不迭代哈希表。

**引擎也要钉死** —— 用系统 Chrome 的话,你这台机器的 Chrome 版本就决定了结果。

## 给 Agent 用

`SKILL.md` 是给 agent 看的用法。核心就一句:

> **You can't see pixels. Take the ruler.**

JSON 输出带每条 finding 的节点下标、量化的证据、和要画的辅助线,可以直接拿去改代码。

## 仓

```
packages/visionlint/     一个 npm 包,四个目录
  src/                IR 类型 + 规则引擎 + 辅助线渲染(纯函数,零重依赖)
  src/probe/          DOM 通道:页内探针 + Chrome CDP 驱动
  src/svg/            SVG 通道:usvg wasm 模块
  src/cli/            vlint 命令
crates/                Rust:usvg 采集层(原生 + wasm 同源)
```

## 许可

MIT OR Apache-2.0。字体是 Inter 的子集(SIL OFL 1.1),见 `crates/visionlint-svg-core/fonts/OFL.txt`。

## 相关

- 站点:x-cmd.com/visionlint
- 设计与决策记录:私有仓 `visionlint-dev/mneme`
