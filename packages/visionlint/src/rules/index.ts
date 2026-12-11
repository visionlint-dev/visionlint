import type { Rule } from '../ir.js';
import { align, alignTop } from './align.js';
import { colorRatio } from './color.js';
import { contrast } from './contrast.js';
import { grid } from './grid.js';
import { hues, jump, overflow, overlap, tap, tiny, truncated } from './readability.js';
import { logoBleed, logoCenter, logoDetail, logoFine, logoHues, logoSize, logoStroke } from './logo.js';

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

  // logo — 图标自己的那套:占多大、摆正没、细节多不多、颜色杂不杂、细不细
  logoBleed,
  logoSize,
  logoCenter,
  logoDetail,
  logoHues,
  logoFine,
  logoStroke,
];

export {
  align, alignTop, colorRatio, contrast, grid, hues, jump, overflow, overlap, tap, tiny, truncated,
  logoBleed, logoSize, logoCenter, logoDetail, logoHues, logoFine, logoStroke,
};
