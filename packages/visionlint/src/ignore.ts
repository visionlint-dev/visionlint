import type { Finding, LayoutTree } from './ir.js';

export interface IgnoreRule {
  rule: string;
  /** substring match against a node's CSS selector (DOM channel) or id (SVG) */
  selector?: string;
  /** substring match against the file path or url */
  urls?: string[];
}

export interface IgnoreConfig {
  ignore?: IgnoreRule[];
}

/**
 * False positives are the death of this class of tool, so every rule has to be
 * suppressible. Exemptions are data, never code: an engine that knows about
 * one application's panels is an engine that cannot be reused.
 */
export function applyIgnores(
  findings: Finding[],
  config: IgnoreConfig,
  file: string,
  tree?: LayoutTree,
): Finding[] {
  const ignores = config.ignore ?? [];
  if (!ignores.length) return findings;

  const describe = (index: number): string => {
    const n = tree?.nodes[index];
    if (!n) return String(index);
    return `${n.sel ?? ''} ${n.id ?? ''} ${n.text ?? ''}`.trim();
  };

  return findings.filter((f) => {
    const described = f.nodes.map(describe);
    return !ignores.some((ig) => {
      if (ig.rule !== f.rule) return false;
      if (ig.urls && !ig.urls.some((u) => file.includes(u))) return false;
      if (ig.selector && !described.some((d) => d.includes(ig.selector!))) return false;
      return true;
    });
  });
}
