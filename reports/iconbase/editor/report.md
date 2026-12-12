# 版面检查报告 · https://x-cmd.com/iconbase/editor

由 [VisionLint](https://x-cmd.com/visionlint) 生成 —— 每条都带着量出来的数字;**示意图是问题所在位置的截图,红框标的就是问题**。

输入 `https://x-cmd.com/iconbase/editor` · 通道 dom · 视口 1280×900 · 页面 1280×1053 · Chrome 158.0.0.0 · 3 处

## 怎么处置

**这份报告只提问题,不给改法** —— 怎么改、要不要改,由读这份报告的人分析决定。

判定某条是「有意为之的取舍」而不是缺陷,写进项目的已知例外,它就不会再报:

`.x-cmd/visionlint/known-exceptions.json`

```json
{
  "exclude": [
    { "pages": ["/iconbase/editor"], "rules": ["contrast"], "note": "为什么接受这条" }
  ]
}
```

一条规则一条 —— 接受哪条就留哪条,别的一起删掉。

`note` 要写 —— 将来的人才知道这是决定还是疏忽。

## 一览

| 级别 | 规则 | 问题 | 元素 | 示意图 |
|---|---|---|---|---|
| error | `contrast` | 3 处文字对比度只有 3.81:1(要 4.5:1)—— #726f7e 压在 #131218 上 | 3 | [合成](./01-contrast-diagram.png) · [位置](./01-contrast.png) |
| error | `contrast` | 13 处文字对比度只有 3.49:1(要 4.5:1)—— #726f7e 压在 #1c1b22 上 | 13 | [合成](./02-contrast-diagram.png) · [位置](./02-contrast.png) |
| error | `contrast` | 「-」对比度只有 3.12:1(要 4.5:1) | 1 | [合成](./03-contrast-diagram.png) · [位置](./03-contrast.png) |

## 逐条

### 1. 3 处文字对比度只有 3.81:1(要 4.5:1)—— #726f7e 压在 #131218 上

- 规则:`contrast` · 级别 `error` · 涉及 3 个元素
- 数据:`{"ratio":3.81,"required":4.5,"count":3,"fontSize":20,"large":false,"foreground":"#726f7e","background":"#131218","fgRgb":{"r":114,"g":111,"b":126},"bgRgb":{"r":19,"g":18,"b":24}}`
- 处置:这一条是问题还是取舍,由读者判断;若接受,写进已知例外(见「怎么处置」)。

<details>
<summary>涉及的元素(3 个)—— 点开看它们在哪</summary>

| # | 选择器 | 文字 | x | y | 宽 | 高 | 字色 | 底色 |
|---|---|---|---|---|---|---|---|---|
| 9 | `span.slash` | / | 121 | 10 | 5 | 33 | #726f7e | #131218 |
| 180 | `p.tail` | 产出由 URL 完全决定,可长缓存、可 data URI 内嵌 —— 合成逻辑在… | 50 | 829 | 1180 | 61 | #726f7e | #131218 |
| 190 | `p.foot-note` | 商标方要下架某个图标?走 issue | 72 | 992 | 1136 | 21 | #726f7e | #131218 |

</details>

![现在 vs 达标](./01-contrast-diagram.png)

![问题在页面上的位置(共 3 处,红框标的是其中一处)](./01-contrast.png)

### 2. 13 处文字对比度只有 3.49:1(要 4.5:1)—— #726f7e 压在 #1c1b22 上

- 规则:`contrast` · 级别 `error` · 涉及 13 个元素
- 数据:`{"ratio":3.49,"required":4.5,"count":13,"fontSize":13.5,"large":false,"foreground":"#726f7e","background":"#1c1b22","fgRgb":{"r":114,"g":111,"b":126},"bgRgb":{"r":28,"g":27,"b":34}}`
- 处置:这一条是问题还是取舍,由读者判断;若接受,写进已知例外(见「怎么处置」)。

<details>
<summary>涉及的元素(13 个)—— 点开看它们在哪</summary>

| # | 选择器 | 文字 | x | y | 宽 | 高 | 字色 | 底色 |
|---|---|---|---|---|---|---|---|---|
| 54 | `span.empty` | 点下面的槽位选图标,即得合成 URL | 176 | 307 | 241 | 54 | #726f7e | #1c1b22 |
| 69 | `p.note` | 合成过的图标,它的  —— (角标)、(框里放字)、(图文)、(左右):地址是 … | 92 | 645 | 409 | 104 | #726f7e | #1c1b22 |
| 70 | `b` | id 就是这段表达式 | 195 | 647 | 98 | 15 | #726f7e | #1c1b22 |
| 71 | `code` | infra:server^2 | 321 | 648 | 101 | 14 | #726f7e | #1c1b22 |
| 72 | `code` | frame:board{API} | 92 | 669 | 116 | 14 | #726f7e | #1c1b22 |
| 73 | `code` | people:team--{IBM} | 277 | 669 | 130 | 14 | #726f7e | #1c1b22 |
| 74 | `code` | a--b | 452 | 669 | 29 | 14 | #726f7e | #1c1b22 |
| 75 | `code` | /draw/<表达式> | 152 | 689 | 94 | 14 | #726f7e | #1c1b22 |
| 76 | `code` | ^ | 467 | 689 | 7 | 14 | #726f7e | #1c1b22 |
| 77 | `code` | ^^ | 116 | 710 | 14 | 14 | #726f7e | #1c1b22 |
| 78 | `code` | _ | 170 | 710 | 7 | 14 | #726f7e | #1c1b22 |
| 79 | `code` | __ | 216 | 710 | 14 | 14 | #726f7e | #1c1b22 |
| 80 | `code` | cat:concept#(macaron) | 92 | 710 | 344 | 35 | #726f7e | #1c1b22 |

</details>

![现在 vs 达标](./02-contrast-diagram.png)

![问题在页面上的位置(共 13 处,红框标的是其中一处)](./02-contrast.png)

### 3. 「-」对比度只有 3.12:1(要 4.5:1)

- 规则:`contrast` · 级别 `error` · 涉及 1 个元素
- 数据:`{"ratio":3.12,"required":4.5,"count":1,"fontSize":12,"large":false,"foreground":"#726f7e","background":"#26242e","fgRgb":{"r":114,"g":111,"b":126},"bgRgb":{"r":38,"g":36,"b":46}}`
- 处置:这一条是问题还是取舍,由读者判断;若接受,写进已知例外(见「怎么处置」)。

| # | 选择器 | 文字 | x | y | 宽 | 高 | 字色 | 底色 |
|---|---|---|---|---|---|---|---|---|
| 63 | `code#o-id` | - | 164 | 559 | 277 | 34 | #726f7e | #26242e |

![现在 vs 达标](./03-contrast-diagram.png)

![问题在页面上的位置](./03-contrast.png)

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
