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
};

export type ConfigOverrides = Partial<RuleConfig>;

export function makeConfig(overrides: ConfigOverrides = {}): RuleConfig {
  return { ...DEFAULT_CONFIG, ...overrides };
}
