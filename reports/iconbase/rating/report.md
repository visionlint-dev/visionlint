# 版面检查报告 · https://x-cmd.com/iconbase/rating

由 [VisionLint](https://x-cmd.com/visionlint) 生成 —— 每条都带着量出来的数字;**示意图是问题所在位置的截图,红框标的就是问题**。

输入 `https://x-cmd.com/iconbase/rating` · 通道 dom · 画布 1280×900 · 2 处

## 一览

| 级别 | 规则 | 问题 | 元素 |
|---|---|---|---|
| error | `contrast` | 3 处文字对比度只有 3.81:1(要 4.5:1)—— #726f7e 压在 #131218 上 | 3 |
| error | `contrast` | 33 处文字对比度只有 3.64:1(要 4.5:1)—— #726f7e 压在 #18171e 上 | 33 |

## 逐条

### 1. 3 处文字对比度只有 3.81:1(要 4.5:1)—— #726f7e 压在 #131218 上

- 规则:`contrast` · 级别 `error` · 涉及 3 个元素
- 数据:`{"ratio":3.81,"required":4.5,"count":3,"fontSize":20,"large":false,"foreground":"#726f7e","background":"#131218","fgRgb":{"r":114,"g":111,"b":126},"bgRgb":{"r":19,"g":18,"b":24}}`

![contrast](./01-contrast.png)

### 2. 33 处文字对比度只有 3.64:1(要 4.5:1)—— #726f7e 压在 #18171e 上

- 规则:`contrast` · 级别 `error` · 涉及 33 个元素
- 数据:`{"ratio":3.64,"required":4.5,"count":33,"fontSize":12,"large":false,"foreground":"#726f7e","background":"#18171e","fgRgb":{"r":114,"g":111,"b":126},"bgRgb":{"r":24,"g":23,"b":30}}`

![contrast](./02-contrast.png)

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
