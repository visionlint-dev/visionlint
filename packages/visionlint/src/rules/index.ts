import type { Rule } from '../ir.js';
import { align, alignTop } from './align.js';
import { colorRatio } from './color.js';
import { contrast } from './contrast.js';
import { grid } from './grid.js';
import { hues, jump, overflow, overlap, tap, tiny, truncated } from './readability.js';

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
];

export { align, alignTop, colorRatio, contrast, grid, hues, jump, overflow, overlap, tap, tiny, truncated };
