export * from './ir.js';
export { DEFAULT_CONFIG, makeConfig, type ConfigOverrides } from './config.js';
export { lint, compareFindings, type LintOptions } from './engine.js';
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
