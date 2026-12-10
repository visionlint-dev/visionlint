import type { Finding, LayoutTree, Rule, RuleConfig } from '../ir.js';
import { labelOf } from '../tree.js';

/**
 * Base-unit grid.
 *
 * Position is the primary judgement: "everything starts on the grid" is what
 * designers actually mean. Size is a much weaker signal — a 13px label is
 * perfectly normal — so it stays off by default.
 *
 * v0.1 keeps this to the SVG channel. A web layout is not obliged to sit on
 * an 8pt grid, so reporting it there would be noise.
 */
export const grid: Rule = {
  id: 'grid',
  level: 'warn',
  needs: [],
  channels: ['svg'],
  run(tree: LayoutTree, cfg: RuleConfig): Finding[] {
    const unit = cfg.gridUnit;
    if (unit <= 0) return [];
    const tol = unit * cfg.gridToleranceRatio;
    const out: Finding[] = [];

    for (const n of tree.nodes) {
      const checks: Array<{ axis: 'x' | 'y'; pos: number; label: string }> = [
        { axis: 'x', pos: n.rect.x, label: '左边' },
        { axis: 'y', pos: n.rect.y, label: '上边' },
      ];

      for (const c of checks) {
        const remainder = c.pos - Math.round(c.pos / unit) * unit;
        if (Math.abs(remainder) <= tol) continue;
        out.push({
          rule: 'grid',
          level: 'warn',
          message: `「${labelOf(n)}」${c.label}偏离 ${unit}px 网格 ${remainder}px`,
          nodes: [n.index],
          detail: { axis: c.axis, position: c.pos, remainder, unit },
          guidelines: [{ kind: 'outline', rect: n.rect, color: 'bad' }],
        });
      }

      if (!cfg.gridCheckSize) continue;
      const sizes: Array<{ axis: 'x' | 'y'; len: number; label: string }> = [
        { axis: 'x', len: n.rect.width, label: '宽' },
        { axis: 'y', len: n.rect.height, label: '高' },
      ];
      for (const s of sizes) {
        const remainder = s.len - Math.round(s.len / unit) * unit;
        if (Math.abs(remainder) <= tol) continue;
        out.push({
          rule: 'grid',
          level: 'info',
          message: `「${labelOf(n)}」${s.label}度不是 ${unit}px 的整数倍(${remainder}px)`,
          nodes: [n.index],
          detail: { axis: s.axis, length: s.len, remainder, unit },
          guidelines: [{ kind: 'outline', rect: n.rect, color: 'neutral' }],
        });
      }
    }

    return out;
  },
};
