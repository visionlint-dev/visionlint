# 版面检查报告 · https://x-cmd.com/iconbase/editor

由 [VisionLint](https://x-cmd.com/visionlint) 生成 —— 每条都带着量出来的数字;**示意图是问题所在位置的截图,红框标的就是问题**。

输入 `https://x-cmd.com/iconbase/editor` · 通道 dom · 画布 1280×900 · 6 处

## 一览

| 级别 | 规则 | 问题 | 元素 |
|---|---|---|---|
| error | `contrast` | 3 处文字对比度只有 3.81:1(要 4.5:1)—— #726f7e 压在 #131218 上 | 3 |
| error | `contrast` | 13 处文字对比度只有 3.49:1(要 4.5:1)—— #726f7e 压在 #1c1b22 上 | 13 |
| error | `contrast` | 「-」对比度只有 3.12:1(要 4.5:1) | 1 |
| warn | `tap` | 3 处可点区域高只有 21(要 24×24) | 3 |
| warn | `tap` | 2 处可点区域高只有 21(要 24×24) | 2 |
| warn | `tap` | 可点区域只有 44×21(a) | 1 |

## 逐条

### 1. 3 处文字对比度只有 3.81:1(要 4.5:1)—— #726f7e 压在 #131218 上

- 规则:`contrast` · 级别 `error` · 涉及 3 个元素
- 数据:`{"ratio":3.81,"required":4.5,"count":3,"fontSize":20,"large":false,"foreground":"#726f7e","background":"#131218","fgRgb":{"r":114,"g":111,"b":126},"bgRgb":{"r":19,"g":18,"b":24}}`

![contrast](./01-contrast.png)

### 2. 13 处文字对比度只有 3.49:1(要 4.5:1)—— #726f7e 压在 #1c1b22 上

- 规则:`contrast` · 级别 `error` · 涉及 13 个元素
- 数据:`{"ratio":3.49,"required":4.5,"count":13,"fontSize":13.5,"large":false,"foreground":"#726f7e","background":"#1c1b22","fgRgb":{"r":114,"g":111,"b":126},"bgRgb":{"r":28,"g":27,"b":34}}`

![contrast](./02-contrast.png)

### 3. 「-」对比度只有 3.12:1(要 4.5:1)

- 规则:`contrast` · 级别 `error` · 涉及 1 个元素
- 数据:`{"ratio":3.12,"required":4.5,"count":1,"fontSize":12,"large":false,"foreground":"#726f7e","background":"#26242e","fgRgb":{"r":114,"g":111,"b":126},"bgRgb":{"r":38,"g":36,"b":46}}`

![contrast](./03-contrast.png)

### 4. 3 处可点区域高只有 21(要 24×24)

- 规则:`tap` · 级别 `warn` · 涉及 3 个元素
- 数据:`{"width":26,"height":21,"count":3}`

![tap](./04-tap.png)

### 5. 2 处可点区域高只有 21(要 24×24)

- 规则:`tap` · 级别 `warn` · 涉及 2 个元素
- 数据:`{"width":39,"height":21,"count":2}`

![tap](./05-tap.png)

### 6. 可点区域只有 44×21(a)

- 规则:`tap` · 级别 `warn` · 涉及 1 个元素
- 数据:`{"width":44,"height":21,"count":1}`

![tap](./06-tap.png)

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
