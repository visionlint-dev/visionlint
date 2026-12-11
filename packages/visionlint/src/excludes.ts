import type { Finding, LayoutTree } from './ir.js';

/**
 * Known exceptions: the findings a project has decided to live with.
 *
 * Different from the per-finding exemptions in the lint config — this is
 * "on this page, this rule does not apply", written down so nobody has to
 * re-litigate it. The note says why, which is the part that matters later.
 */
export interface ExcludeEntry {
  /** page patterns: `*` matches anything, `**` spans path segments */
  pages?: string[];
  /** rule ids; `*` matches any */
  rules?: string[];
  /** only exclude findings that touch this selector */
  selector?: string;
  /** why this is excluded */
  note?: string;
}

export interface ExcludeConfig {
  exclude?: ExcludeEntry[];
}

/** The path a project keeps its known exceptions in. */
export const EXCLUDE_PATH = '.x-cmd/visionlint/known-exceptions.json';

function pageMatches(pattern: string, url: string): boolean {
  if (pattern === '*') return true;
  const target = url;
  if (pattern.includes('**')) {
    const parts = pattern.split('**').map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return true;
    let at = 0;
    for (const part of parts) {
      const i = target.indexOf(part, at);
      if (i === -1) return false;
      at = i + part.length;
    }
    return true;
  }
  return target.includes(pattern);
}

/**
 * Drop the findings a project has already decided about.
 *
 * The url is what the pages are matched against — a path fragment works
 * (`/iconbase/`), a full pattern works too.
 */
export function applyExcludes(
  findings: Finding[],
  config: ExcludeConfig | undefined,
  url: string,
  tree?: LayoutTree,
): { kept: Finding[]; excluded: { finding: Finding; note?: string }[] } {
  const entries = config?.exclude ?? [];
  if (!entries.length) return { kept: findings, excluded: [] };

  const kept: Finding[] = [];
  const excluded: { finding: Finding; note?: string }[] = [];

  for (const finding of findings) {
    const hit = entries.find((e) => {
      const rules = e.rules ?? ['*'];
      if (!rules.includes('*') && !rules.includes(finding.rule)) return false;
      const pages = e.pages ?? ['*'];
      if (!pages.some((p) => pageMatches(p, url))) return false;
      if (e.selector) {
        if (!tree) return false;
        const hitSel = finding.nodes.some((i) => {
          const n = tree.nodes[i];
          return !!n && `${n.sel ?? ''} ${n.id ?? ''}`.includes(e.selector!);
        });
        if (!hitSel) return false;
      }
      return true;
    });

    if (hit) excluded.push({ finding, note: hit.note });
    else kept.push(finding);
  }

  return { kept, excluded };
}
