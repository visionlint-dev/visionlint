export * from './ir.js';
export { DEFAULT_CONFIG, makeConfig, type ConfigOverrides } from './config.js';
export { lint, compareFindings, type LintOptions } from './engine.js';
// 「两枚像不像」—— 一批图标里分不出来的那些对
export { findAlikePairs, ALIKE_THRESHOLD, type AlikeIcon, type AlikePair, type AlikeOptions } from './likeness.js';
// SVG 通道的入口 —— 量一批图标(而不是一个)时要它
export { parseSvg } from './svg/index.js';
export { RULES } from './rules/index.js';
export { renderOverlay, renderOverlayBody, mergeIntoDesign, type OverlayOptions } from './overlay.js';
export { fmtNum, escapeXml } from './format.js';
export { labelOf, hasText, isAncestor, isAlignable, textNodes } from './tree.js';
export { applyIgnores, type IgnoreRule, type IgnoreConfig } from './ignore.js';
export { defineRule, validateRule } from './define.js';
export {
  PRESETS,
  findPreset,
  goldenSpiral,
  iconGrid,
  goldenSpiralPath,
  type Preset,
  type PresetId,
} from './presets.js';
