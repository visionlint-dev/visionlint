import type { Rule } from '../ir.js';
import { align, alignTop } from './align.js';
import { colorRatio } from './color.js';
import { contrast } from './contrast.js';
import { grid } from './grid.js';
import { hues, jump, overflow, overlap, tap, tiny, truncated } from './readability.js';
import { logoBleed, logoCenter, logoFine, logoHues, logoSize, logoStroke } from './logo.js';
import { a11yField, a11yName } from './a11y.js';
import { pageCanonical, pageDescription, pageLang, pageTitle } from './page.js';
import { seoCanonical, seoDescription, seoHeading, seoJsonLd, seoSocial, seoTitle } from './seo.js';

/**
 * The v0.1 rule set.
 *
 * Order here does not matter — the engine sorts the findings afterwards — but
 * grouping by family keeps the list readable.
 */
export const RULES: Rule[] = [
  // readability — objective problems: information cannot be read
  overlap,
  overflow,
  truncated,
  tiny,
  tap,

  // geometry — objective problems: things are not where they should be
  align,
  alignTop,
  grid,

  // style — subjective suggestions
  jump,
  hues,
  colorRatio,
  contrast,

  // a11y — 读屏读不读得到:控件有没有名字、输入框有没有 label
  a11yName,
  a11yField,

  // page — 页面级:title / description / canonical / lang
  pageTitle,
  pageDescription,
  pageCanonical,
  pageLang,

  // seo — 搜索结果里能不能被找到、被说清楚
  seoTitle,
  seoDescription,
  seoCanonical,
  seoSocial,
  seoJsonLd,
  seoHeading,

  // logo — 图标自己的那套:占多大、摆正没、细节多不多、颜色杂不杂、细不细
  logoBleed,
  logoSize,
  logoCenter,
  logoHues,
  logoFine,
  logoStroke,
];

export {
  align, alignTop, colorRatio, contrast, grid, hues, jump, overflow, overlap, tap, tiny, truncated,
  logoBleed, logoSize, logoCenter, logoHues, logoFine, logoStroke,
};
