# reports —— 版面检查报告

这些是 [VisionLint](https://x-cmd.com/visionlint) 生成的报告,每个网站一个目录,
每个页面一份 `report.md` 加上若干张示意图。

**报告的两种读者:**

- **文字与数据** —— `report.md` 里每条 finding 都带着量出来的数字(比值、像素、个数)、
  规则 id、级别、涉及的元素下标。agent 可以直接读它去改代码。
- **示意图** —— 每条 finding 一张图。**问题所在位置的截图,红框标的就是问题**;
  对比度这类"看图才知道暗"的问题,给的是合成示意图(现在 vs 要达标,并排)。

报告是用 `vlint report <输入> --report <目录>` 生成的:

```sh
vlint report https://x-cmd.com/iconbase/ --report reports/iconbase/index
```

## 目录

| 站点 | 页面 | 报告 |
|---|---|---|
| iconbase | 首页 | [index](iconbase/index/report.md) |
| iconbase | 文档 | [docs](iconbase/docs/report.md) |
| iconbase | 编辑器 | [editor](iconbase/editor/report.md) |
| iconbase | 评分台 | [rating](iconbase/rating/report.md) |
| iconbase | travel | [travel](iconbase/travel/report.md) |

对应的 issue 在 [iconbase/iconbase](https://github.com/iconbase/iconbase/issues)。
总纲在 [visionlint-dev/visionlint#1](https://github.com/visionlint-dev/visionlint/issues/1)。
