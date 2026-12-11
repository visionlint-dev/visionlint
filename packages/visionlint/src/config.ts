import type { RuleConfig } from './ir.js';

/**
 * Thresholds are design taste, not law. Every one of them lives here so a
 * project can tune them without touching rule code.
 */
export const DEFAULT_CONFIG: RuleConfig = {
  overlapMinRatio: 0.12,
  overlapEpsilon: 2,

  overflowEpsilon: 2,
  overflowMinWidth: 40,

  truncateEpsilon: 2,

  minFontSize: 11,

  minTapSize: 24,

  alignGroupMin: 3,
  alignModeRatio: 0.7,
  alignTolerance: 2,

  fontJumpRatio: 2.6,

  maxHues: 5,
  hueGrayRange: 24,

  gridUnit: 8,
  gridToleranceRatio: 0.01,
  gridCheckSize: false,


  // colour balance — below colorMinShare a colour is not "visible"
  colorMinShare: 0.02,
  colorDominantMin: 0.4,
  colorMaxKinds: 4,

  // safe margin
  safeMargin: 16,

  // WCAG AA contrast
  contrastMinNormal: 4.5,
  contrastMinLarge: 3,
  contrastLargeSize: 24,
  contrastLargeBoldSize: 18.66,

  // logo —— 阈值是从一批真图标里量的:一半的图标占画布 79%,九成占 87%。
  // 68% 是「最松的那一成」,低于它的在 24px 的格子里确实缩得太小 ✗
  logoMinFill: 0.68,
  logoBleedEpsilon: 0.01,
  logoCenterTol: 0.08,
  logoMaxElements: 10,
  // 色相:实测自绘那批的中位数是 3 个色相,四分之三在 4 个以内 ——
  // 超过 4 个的(86 枚)在小图标上是真的读不出主体 ✗
  logoMaxHues: 4,
  logoMinFeature: 0.05,
  // 笔画:实测自绘那批的笔画中位数是 1.4px(24px 画布),一成在 1.0px 以下 ——
  // 低于 1.0px 的那笔缩到 24px 就真的没了 ✗
  logoMinStroke: 0.04,
  // 默认按 24px 判(图标的目录页是那个大小);架构图里 48px —— 那些细笔画就看得见了
  logoAtSize: 24,

  // 默认量版面;量图标时改成 logo —— 两族混着跑全是噪声
  scope: 'layout',

};

export type ConfigOverrides = Partial<RuleConfig>;

export function makeConfig(overrides: ConfigOverrides = {}): RuleConfig {
  return { ...DEFAULT_CONFIG, ...overrides };
}
