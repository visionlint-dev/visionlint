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
};

export type ConfigOverrides = Partial<RuleConfig>;

export function makeConfig(overrides: ConfigOverrides = {}): RuleConfig {
  return { ...DEFAULT_CONFIG, ...overrides };
}
