# 版面检查报告 · https://x-cmd.com/iconbase/rating

由 [VisionLint](https://x-cmd.com/visionlint) 生成 —— 每条都带着量出来的数字;**示意图是问题所在位置的截图,红框标的就是问题**。

输入 `https://x-cmd.com/iconbase/rating` · 通道 dom · 视口 1280×900 · 页面 1280×900 · Chrome 158.0.0.0 · 2 处

## 怎么处置

**这份报告只提问题,不给改法** —— 怎么改、要不要改,由读这份报告的人分析决定。

判定某条是「有意为之的取舍」而不是缺陷,写进项目的已知例外,它就不会再报:

`.x-cmd/visionlint/known-exceptions.json`

```json
{
  "exclude": [
    { "pages": ["/iconbase/rating"], "rules": ["contrast"], "note": "为什么接受这条" }
  ]
}
```

一条规则一条 —— 接受哪条就留哪条,别的一起删掉。

`note` 要写 —— 将来的人才知道这是决定还是疏忽。

## 一览

| 级别 | 规则 | 问题 | 元素 | 示意图 |
|---|---|---|---|---|
| error | `contrast` | 「/」对比度只有 3.81:1(要 4.5:1) | 1 | [合成](./01-contrast-diagram.png) · [位置](./01-contrast.png) |
| error | `contrast` | 「第三方分类不收。均分 < 8 或未评 = 。」对比度只有 3.64:1(要 4.5:1) | 1 | [合成](./02-contrast-diagram.png) · [位置](./02-contrast.png) |

## 逐条

### 1. 「/」对比度只有 3.81:1(要 4.5:1)

- 规则:`contrast` · 级别 `error` · 涉及 1 个元素
- 数据:`{"ratio":3.81,"required":4.5,"count":1,"fontSize":20,"large":false,"foreground":"#726f7e","background":"#131218","fgRgb":{"r":114,"g":111,"b":126},"bgRgb":{"r":19,"g":18,"b":24}}`
- 处置:这一条是问题还是取舍,由读者判断;若接受,写进已知例外(见「怎么处置」)。

| # | 选择器 | 文字 | x | y | 宽 | 高 | 字色 | 底色 |
|---|---|---|---|---|---|---|---|---|
| 9 | `span.slash` | / | 121 | 10 | 5 | 33 | #726f7e | #131218 |

![现在 vs 达标](./01-contrast-diagram.png)

![问题在页面上的位置](./01-contrast.png)

### 2. 「第三方分类不收。均分 < 8 或未评 = 。」对比度只有 3.64:1(要 4.5:1)

- 规则:`contrast` · 级别 `error` · 涉及 1 个元素
- 数据:`{"ratio":3.64,"required":4.5,"count":1,"fontSize":12,"large":false,"foreground":"#726f7e","background":"#18171e","fgRgb":{"r":114,"g":111,"b":126},"bgRgb":{"r":24,"g":23,"b":30}}`
- 处置:这一条是问题还是取舍,由读者判断;若接受,写进已知例外(见「怎么处置」)。

| # | 选择器 | 文字 | x | y | 宽 | 高 | 字色 | 底色 |
|---|---|---|---|---|---|---|---|---|
| 33 | `p.sub2` | 第三方分类不收。均分 < 8 或未评 = 。 | 20 | 102 | 207 | 40 | #726f7e | #18171e |

![现在 vs 达标](./02-contrast-diagram.png)

![问题在页面上的位置](./02-contrast.png)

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
