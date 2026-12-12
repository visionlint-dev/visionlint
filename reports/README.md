# reports —— 版面检查报告

这些是 [VisionLint](https://x-cmd.com/visionlint) 生成的报告,每个网站一个目录,
每个页面一份 `report.md` 加上若干张示意图。

**报告的两种读者:**

- **文字与数据** —— `report.md` 里每条 finding 都带着量出来的数字(比值、像素、个数)、
  规则 id、级别,以及**涉及的元素清单**(下标、选择器、文字、坐标、字色与底色)。
  agent 可以直接读它去改代码。`findings.json` 是同一份东西的机器可读版本。
- **示意图** —— 每条 finding 一张图。**问题所在位置的截图,红框标的就是问题**;
  对比度这类"看图才知道暗"的问题,另给一张合成示意图(现在 vs 达标示例,并排)。

**报告只提问题,不给改法** —— 怎么改、要不要改由读者决定。判定某条是取舍而不是缺陷的,
写进项目的已知例外(`.x-cmd/visionlint/known-exceptions.json`),它就不会再报。

报告是用 `vlint report <输入> --report <目录>` 生成的:

```sh
vlint report https://x-cmd.com/iconbase/ --report reports/iconbase/index
```

图会自己检查:空白的、或者裁不到红框的,不写进报告 —— 宁可没有图,不要一张空图。

## 目录

| 站点 | 页面 | 报告 |
|---|---|---|
| iconbase | 首页 | [index](iconbase/index/report.md) |
| iconbase | 文档 | [docs](iconbase/docs/report.md) |
| iconbase | 编辑器 | [editor](iconbase/editor/report.md) |
| iconbase | 评分台 | [rating](iconbase/rating/report.md) |
| iconbase | travel | [travel](iconbase/travel/report.md) |
| nameprice | 首页 | [index](nameprice/index/report.md) |
| nameprice | 热门榜 | [stars](nameprice/stars/report.md) |
| nameprice | 指南 | [guide](nameprice/guide/report.md) |
| nameprice | 指南 · 取名 | [pick-a-name](nameprice/pick-a-name/report.md) |
| nameprice | 指南 · 估值 | [valuation](nameprice/valuation/report.md) |
| nameprice | 指南 · 商标 | [trademark](nameprice/trademark/report.md) |
| nameprice | 指南 · 注册 | [registration](nameprice/registration/report.md) |
| nameprice | 指南 · 命名空间 | [namespace](nameprice/namespace/report.md) |
| nameprice | 指南 · 顶级域 | [tld](nameprice/tld/report.md) |
| nameprice | 指南 · 已占用 | [taken](nameprice/taken/report.md) |
| nameprice | 文档 | [docs](nameprice/docs/report.md) |
| nameprice | 文档 · 评分 | [scoring](nameprice/scoring/report.md) |
| nameprice | 文档 · 公司库 | [companies](nameprice/companies/report.md) |
| nameprice | 品牌页 | [Apple](nameprice/brand-Apple/report.md) |

对应的 issue 在 [iconbase/iconbase](https://github.com/iconbase/iconbase/issues)
与 [x-cmd/nameprice](https://github.com/x-cmd/nameprice/issues)。
总纲在 [visionlint-dev/visionlint#1](https://github.com/visionlint-dev/visionlint/issues/1)。
