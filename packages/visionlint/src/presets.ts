import type { Guideline, LayoutTree } from './ir.js';
import { fmtNum } from './format.js';

/**
 * Presets add guides to the overlay — the things a designer wants to look at
 * rather than things that are wrong.
 *
 * A preset is not a rule. Rules produce findings; presets produce lines.
 */

export type PresetId = 'base' | 'golden-spiral' | 'icon-grid';

export interface Preset {
  id: PresetId;
  label: string;
  description: string;
  /** the channels the preset draws on */
  channels: Array<'svg' | 'dom'>;
  guides(tree: LayoutTree): Guideline[];
}

const PHI = (1 + Math.sqrt(5)) / 2;

/**
 * The golden spiral as a logarithmic spiral.
 *
 * r = a·e^(bθ) with b = ln(φ)/(π/2) — the curve that turns through the
 * golden ratio every quarter turn. This is what design tools draw as the
 * "golden spiral"; the golden-rectangle construction is the same curve
 * approximated by arcs.
 */
export function goldenSpiralPath(width: number, height: number, turns = 4): string {
  const b = Math.log(PHI) / (Math.PI / 2);
  const cx = width / 2;
  const cy = height / 2;
  const maxRadius = Math.min(width, height) / 2;
  const a = maxRadius / Math.exp(b * turns * 2 * Math.PI);
  const steps = 360;

  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * turns * 2 * Math.PI;
    const r = a * Math.exp(b * t);
    const x = cx + r * Math.cos(t - Math.PI / 2);
    const y = cy + r * Math.sin(t - Math.PI / 2);
    d += `${i === 0 ? 'M' : 'L'}${fmtNum(x)} ${fmtNum(y)}`;
  }
  return d;
}

export const goldenSpiral: Preset = {
  id: 'golden-spiral',
  label: 'Golden Spiral',
  description: '黄金螺旋 —— 对数螺旋,每转过四分之一圈长度乘以 φ',
  channels: ['svg', 'dom'],
  guides(tree: LayoutTree): Guideline[] {
    const { width, height } = tree.canvas;
    return [
      {
        kind: 'path',
        d: goldenSpiralPath(width, height),
        color: 'neutral',
        width: 1.5,
      },
    ];
  },
};

/**
 * The Apple-style icon grid: a ten by ten unit grid with the key squares
 * marked — two of 20%, two of 30% and one of 60%.
 *
 * The squares overlap by design; this is a placement guide, not a partition.
 */
export const iconGrid: Preset = {
  id: 'icon-grid',
  label: 'Icon Grid',
  description: '图标网格 —— 10×10 单位网格,标出 20/20/30/30/60 几个关键方块',
  channels: ['svg', 'dom'],
  guides(tree: LayoutTree): Guideline[] {
    const { width, height } = tree.canvas;
    const side = Math.min(width, height);
    const x0 = (width - side) / 2;
    const y0 = (height - side) / 2;
    const u = side / 10;

    const guides: Guideline[] = [];

    for (let i = 1; i < 10; i++) {
      guides.push({ kind: 'grid', axis: 'x', pos: x0 + i * u });
      guides.push({ kind: 'grid', axis: 'y', pos: y0 + i * u });
    }

    const squares: Array<[number, number, number]> = [
      [0, 0, 2],
      [8, 0, 2],
      [0, 7, 3],
      [7, 7, 3],
      [2, 4, 6],
    ];
    for (const [gx, gy, gs] of squares) {
      guides.push({
        kind: 'outline',
        rect: { x: x0 + gx * u, y: y0 + gy * u, width: gs * u, height: gs * u },
        color: 'neutral',
      });
    }

    return guides;
  },
};

export const PRESETS: Preset[] = [goldenSpiral, iconGrid];

export function findPreset(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}
