# 版面检查报告 · https://x-cmd.com/nameprice/docs/companies

由 [VisionLint](https://x-cmd.com/visionlint) 生成 —— 每条都带着量出来的数字;**示意图是问题所在位置的截图,红框标的就是问题**。

输入 `https://x-cmd.com/nameprice/docs/companies` · 通道 dom · 视口 1280×900 · 页面 1280×174870 · **只量了上面 12000px** · Chrome 158.0.0.0 · 1 处

## 怎么处置

**这份报告只提问题,不给改法** —— 怎么改、要不要改,由读这份报告的人分析决定。

判定某条是「有意为之的取舍」而不是缺陷,写进项目的已知例外,它就不会再报:

`.x-cmd/visionlint/known-exceptions.json`

```json
{
  "exclude": [
    { "pages": ["/nameprice/docs/companies"], "rules": ["contrast"], "note": "为什么接受这条" }
  ]
}
```

一条规则一条 —— 接受哪条就留哪条,别的一起删掉。

`note` 要写 —— 将来的人才知道这是决定还是疏忽。

## 一览

| 级别 | 规则 | 问题 | 元素 | 示意图 |
|---|---|---|---|---|
| error | `contrast` | 「免费」对比度只有 3.19:1(要 4.5:1) | 1 | [合成](./01-contrast-diagram.png) · [位置](./01-contrast.png) |

## 逐条

### 1. 「免费」对比度只有 3.19:1(要 4.5:1)

- 规则:`contrast` · 级别 `error` · 涉及 1 个元素
- 数据:`{"ratio":3.19,"required":4.5,"count":1,"fontSize":11.5,"large":false,"foreground":"#0f8f7a","background":"#dce8e0","fgRgb":{"r":15,"g":143,"b":122},"bgRgb":{"r":220,"g":232,"b":224}}`
- 处置:这一条是问题还是取舍,由读者判断;若接受,写进已知例外(见「怎么处置」)。

| # | 选择器 | 文字 | x | y | 宽 | 高 | 字色 | 底色 |
|---|---|---|---|---|---|---|---|---|
| 33 | `span.side-free` | 免费 | 238 | 103 | 39 | 23 | #0f8f7a | #dce8e0 |

![现在 vs 达标](./01-contrast-diagram.png)

![问题在页面上的位置](./01-contrast.png)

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
