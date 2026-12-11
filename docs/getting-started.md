# 五分钟上手

## 1. 装

```sh
npm i -g visionlint
```

装完就有两个命令:`vlint` 和 `visionlint`（同一个东西,短的和长的）。

检查网页需要一个浏览器 —— **系统 Chrome 就够**。只有在 CI 里做回归对比时才需要版本钉住的
Chromium（浏览器升级会让结果变,分不清是页面改了还是引擎变了）。

## 2. 量一个矢量稿

```sh
vlint check ./design.svg
```

```
=== visionlint ./design.svg ===
通道 svg · 画布 400×300 · 2 处

[warn] 2 处
  align  「r4」左边差 3.5px(同组多数在 32)
  grid   「r4」左边偏离 8px 网格 3.5px
```

每一条都带着**量出来的数字**,不是「好像有点歪」。

## 3. 量一个网页

```sh
vlint check https://example.com
vlint check ./landing.html
```

同一套规则,同一个引擎。SVG 与 HTML 吐的是同一份几何树。

## 4. 给视觉模型看

```sh
vlint overlay design.svg --for-ai --out merged.svg
```

辅助线并进设计稿,底下垫一圈半透明白光晕 —— 任何底色上都看得见。产出的就是一张
"带刻度的图",直接喂给模型。

## 5. 装进你自己的 agent

```sh
vlint skill --out ~/.claude/skills/visionlint/SKILL.md
```

（Claude Code 也可以直接 clone 这个仓 —— 仓里已经有 `.claude/skills/visionlint/`,clone 即可用。）

skill 讲清了什么时候该用它、怎么读输出、以及三条最容易踩的规矩:

- **`skipped` 里的规则是没跑的,不是通过了**
- 坐标在用户空间,不是设备像素
- `engine.browser` 记着跑出这些数的浏览器版本

## 6. 误报怎么办

这类工具的死穴是误报。**确实是设计的,就加进豁免配置**,别去改规则:

```json
{
  "probe": { "offCanvasSelectors": ["#panel"] },
  "ignore": [ { "rule": "tap", "selector": ".gh-link" } ]
}
```

```sh
vlint check https://example.com --config visionlint.config.json
```

## 7. 写自己的规则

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
vlint check design.svg --rules ./my-rules
```

详见 [`rules.md`](rules.md)。

## 在浏览器里试试

[x-cmd.com/visionlint/playground](https://x-cmd.com/visionlint/playground/) ——
拖个 SVG 进去当场看辅助线。**跑的是同一份核心**:同一套规则、同一个渲染器、同一份 wasm。

## 接下来

- 规则定义与容差:[`specs/rules.md`](specs/rules.md)
- IR 契约(采集层与判定层之间):[`specs/ir.md`](specs/ir.md)
- 写规则:[`rules.md`](rules.md)
