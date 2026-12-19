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

## 三分钟上手

完整版在 [`docs/getting-started.md`](docs/getting-started.md)。

```sh
npm i -g visionlint        # 提供 vlint 与 visionlint 两个命令
vlint check ./design.svg
vlint skill --out ~/.claude/skills/visionlint/SKILL.md   # 装进你自己的 agent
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
vlint check https://example.com --screenshot shot.png   # 顺便截一张视口的图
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
| `color-60-30-10` | info | 没有主色压住场面 / 颜色太多 |
| `contrast` | error | 文字对比度不达 WCAG AA(DOM 通道) |
| `a11y-name` | warn | 可点的东西没有可访问名 —— 读屏念不出这是什么(DOM 通道) |
| `a11y-field` | warn | 表单控件没有 label —— 读屏念不出这一格是干什么的(DOM 通道) |
| `page-title` / `page-description` / `page-canonical` / `page-lang` | warn | 页面级的东西缺了(DOM 通道) |
| `seo-title` / `seo-description` | warn | 标题或摘要太长、太短(结果页放不下)(DOM 通道) |
| `seo-canonical` | warn | canonical 不是绝对地址(DOM 通道) |
| `seo-social` | warn | 分享卡片那一套不齐,或 og:image 是 SVG(DOM 通道) |
| `seo-jsonld` | warn | 结构化数据解不开或没有 @type(DOM 通道) |
| `seo-heading` | warn | 没有 h1,或有不止一个(DOM 通道) |

### 图标那族(`--scope logo`)

版面那套是给网页与设计稿看的;**量图标要换一族** —— 拿「偏离 8px 网格」去量一个
24×24 的图标,满屏都是废话。图标自己关心的是另一回事:

| id | 级别 | 说什么 |
|---|---|---|
| `logo-bleed` | error | 图形出了画布 —— 裁切时会少一截 |
| `logo-size` | warn | 图形占画布太少,缩到 24px 认不出 |
| `logo-center` | warn | 主体没摆正 |
| `logo-detail` | warn | 图元太多,细节糊成一团 |
| `logo-hues` | warn | 色相太多,读不出主体 |
| `logo-fine` | warn | 有细到看不见的形状 |
| `logo-stroke` | warn | 有笔画细到看不见 |

```sh
vlint check ./icon.svg --scope logo
```

阈值全是**画布的比例**,不是绝对像素 —— 同一个图标放大十倍,判定不变 ✓

判定式与容差见 [`docs/specs/rules.md`](docs/specs/rules.md)。

## 「两枚像不像」

一批图标里,哪两枚用户分不出来。几何那几条管的是**单枚**图标画得好不好,
这一族管的是**两枚之间** —— 两个图元各自都合规,摆在一起照样撞:

```sh
vlint alike ./icons --at 24
```

先栅格化成目标尺寸的像素,再比三个信号(颜色、亮度梯度、着墨梯度),三个都高才算像。
同一子目录算一组,只比组内的两枚。门槛是给人看的清单,不是标准:

```sh
vlint alike ./icons --at 24 --threshold 0.85   # 门槛放低,捞得更多
```

量法、门槛怎么来的、实测的数字:[`docs/likeness.md`](docs/likeness.md)。

## 辅助线预设

预设不是规则 —— 规则挑毛病,预设给你看该看的地方:

```sh
vlint overlay ./design.svg --preset golden-spiral --out spiral.svg
vlint overlay ./design.svg --preset icon-grid --out grid.svg
```

**golden-spiral** 画对数黄金螺旋(每转过四分之一圈长度乘以 φ),
**icon-grid** 画 10×10 单位网格与 20/20/30/30/60 几个关键方块。

## 写自己的规则

规则是纯函数,从采集好的几何树到 findings。整个契约就是 `defineRule`:

```js
import { defineRule } from 'visionlint';

export default defineRule({
  id: 'safe-margin',
  level: 'warn',
  needs: [],
  run(tree, cfg) {
    return [];
  },
});
```

```sh
vlint check ./design.svg --rules ./my-rules
```

规则**不许碰 fs、npm、时钟、全局状态** —— 这样同一份规则在终端、边缘、浏览器里跑出来是一样的。
完整的说明与例子在 [`docs/rules.md`](docs/rules.md)。

## 确定性

同一份输入必须逐字节产出同一份辅助线:没有时间戳、没有随机数、没有版本号;
浮点统一格式化;findings 全序排序;输出路径不迭代哈希表。

**引擎也要钉死** —— 用系统 Chrome 的话,你这台机器的 Chrome 版本就决定了结果。

## 给 Agent 用

仓里有现成的 skill —— clone 下来就有(`.claude/skills/visionlint/`),或者
`vlint skill` 打印出来自己装。核心就一句:

> **You can't see pixels. Take the ruler.**

JSON 输出带每条 finding 的节点下标、量化的证据、和要画的辅助线,可以直接拿去改代码。

## 浏览器里试

[x-cmd.com/visionlint/playground](https://x-cmd.com/visionlint/playground/) —— 拖一个 SVG 进去,
当场看到辅助线。**跑的是同一份核心**:wasm 解析、同一套规则、同一个渲染器。

## 仓

```
packages/visionlint/     一个 npm 包
  src/                IR 类型 + 规则引擎 + 辅助线渲染(纯函数,零重依赖)
  src/probe/          DOM 通道:页内探针 + Chrome CDP 驱动
  src/svg/            SVG 通道:usvg wasm 模块
  src/cli/            vlint 命令
  playground/         浏览器版(原生 ES module,不引打包器)
crates/                Rust:usvg 采集层(原生 + wasm 同源)
```

## 中文字体

内置字体覆盖**拉丁 + GB2312 一级字表(3755 个常用汉字)** —— 所以中文稿子开箱就能量准,
不需要另外装字体。字体不在 wasm 里(那会让 wasm 胖三倍),而是随包发布、运行时传进去。

要换字体:

```sh
vlint check ./design.svg --font /path/to/YourFont.ttf
```

**为什么要自带字体**:字体决定文字度量,而度量决定结论。同一份稿子在这台机器和在 CI 上
量出不一样的框,结果就没法复现。

## 许可

MIT OR Apache-2.0。字体是 Inter 的子集(SIL OFL 1.1),见 `crates/visionlint-svg-core/fonts/OFL.txt`。

## 相关

- 站点:x-cmd.com/visionlint
