import type { Finding, LayoutTree, Level, Rule, RuleConfig, LintReport } from './ir.js';
import { RULES } from './rules/index.js';

const LEVEL_ORDER: Record<Level, number> = { error: 0, warn: 1, info: 2 };

/** Total order over findings, so the same input always yields the same report. */
export function compareFindings(a: Finding, b: Finding): number {
  const la = LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level];
  if (la !== 0) return la;
  if (a.rule !== b.rule) return a.rule < b.rule ? -1 : 1;
  const na = a.nodes[0] ?? -1;
  const nb = b.nodes[0] ?? -1;
  if (na !== nb) return na - nb;
  if (a.message !== b.message) return a.message < b.message ? -1 : 1;
  return 0;
}

export interface LintOptions {
  /** run only these rules */
  only?: string[];
  /** skip these rules */
  skip?: string[];
  /** rules loaded from outside the package */
  extraRules?: Rule[];
}

/**
 * Run every applicable rule over a collected tree.
 *
 * A rule whose requirements the channel cannot satisfy is skipped with a
 * reason. Skipping silently would let "text overflow" checks pass on a
 * channel that has no text metrics — wrong answers read as "no problems".
 */
export function lint(
  tree: LayoutTree,
  cfg: RuleConfig,
  file = '',
  options: LintOptions = {},
): LintReport {
  const findings: Finding[] = [];
  const skipped: { rule: string; reason: string }[] = [];

  for (const rule of [...RULES, ...(options.extraRules ?? [])]) {
    if (options.only && options.only.length && !options.only.includes(rule.id)) continue;
    if (options.skip?.includes(rule.id)) continue;

    // 族别不对就不跑 —— 版面那套量图标,出来的全是废话
    const scope = rule.scope ?? 'layout';
    if (scope !== cfg.scope) {
      skipped.push({ rule: rule.id, reason: `不跑:当前是 ${cfg.scope} 族,这条是 ${scope} 族` });
      continue;
    }

    if (rule.channels && !rule.channels.includes(tree.channel)) {
      skipped.push({ rule: rule.id, reason: `此规则不适用于 ${tree.channel} 通道` });
      continue;
    }

    const missing = rule.needs.filter((n) => !tree.capabilities[n]);
    if (missing.length) {
      skipped.push({ rule: rule.id, reason: `缺少通道能力: ${missing.join('、')}` });
      continue;
    }

    findings.push(...rule.run(tree, cfg));
  }

  findings.sort(compareFindings);

  return {
    version: tree.version,
    channel: tree.channel,
    file,
    canvas: tree.canvas,
    findings,
    skipped,
  };
}
