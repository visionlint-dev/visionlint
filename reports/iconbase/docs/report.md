# 版面检查报告 · https://x-cmd.com/iconbase/docs/

由 [VisionLint](https://x-cmd.com/visionlint) 生成 —— 每条都带着量出来的数字;**示意图是问题所在位置的截图,红框标的就是问题**。

输入 `https://x-cmd.com/iconbase/docs/` · 通道 dom · 画布 1280×900 · 5 处

## 一览

| 级别 | 规则 | 问题 | 元素 |
|---|---|---|---|
| error | `contrast` | 「/」对比度只有 3.81:1(要 4.5:1) | 1 |
| warn | `tap` | 可点区域只有 20×30(a.lang-toggle) | 1 |
| warn | `tap` | 3 处可点区域高只有 21(要 24×24) | 3 |
| warn | `tap` | 2 处可点区域高只有 21(要 24×24) | 2 |
| warn | `tap` | 可点区域只有 44×21(a) | 1 |

## 逐条

### 1. 「/」对比度只有 3.81:1(要 4.5:1)

- 规则:`contrast` · 级别 `error` · 涉及 1 个元素
- 数据:`{"ratio":3.81,"required":4.5,"count":1,"fontSize":20,"large":false,"foreground":"#726f7e","background":"#131218","fgRgb":{"r":114,"g":111,"b":126},"bgRgb":{"r":19,"g":18,"b":24}}`

![contrast](./01-contrast.png)

### 2. 可点区域只有 20×30(a.lang-toggle)

- 规则:`tap` · 级别 `warn` · 涉及 1 个元素
- 数据:`{"width":20,"height":30,"count":1}`

![tap](./02-tap.png)

### 3. 3 处可点区域高只有 21(要 24×24)

- 规则:`tap` · 级别 `warn` · 涉及 3 个元素
- 数据:`{"width":26,"height":21,"count":3}`

![tap](./03-tap.png)

### 4. 2 处可点区域高只有 21(要 24×24)

- 规则:`tap` · 级别 `warn` · 涉及 2 个元素
- 数据:`{"width":39,"height":21,"count":2}`

![tap](./04-tap.png)

### 5. 可点区域只有 44×21(a)

- 规则:`tap` · 级别 `warn` · 涉及 1 个元素
- 数据:`{"width":44,"height":21,"count":1}`

![tap](./05-tap.png)

## 没跑的规则

| 规则 | 原因 |
|---|---|
| `grid` | 此规则不适用于 dom 通道 |
| `logo-bleed` | 不跑:当前是 layout 族,这条是 logo 族 |
| `logo-size` | 不跑:当前是 layout 族,这条是 logo 族 |
| `logo-center` | 不跑:当前是 layout 族,这条是 logo 族 |
| `logo-hues` | 不跑:当前是 layout 族,这条是 logo 族 |
| `logo-fine` | 不跑:当前是 layout 族,这条是 logo 族 |
| `logo-stroke` | 不跑:当前是 layout 族,这条是 logo 族 |
