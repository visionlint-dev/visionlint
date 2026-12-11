import type { Finding, Guideline, LayoutTree } from './ir.js';
import { escapeXml, fmtNum } from './format.js';

/**
 * The guideline overlay.
 *
 * Two readers: a human and a vision model. Both need the same thing — green
 * means aligned, red means off. The halo exists for the model: a thin
 * coloured line vanishes against a dark or similarly coloured design, so
 * every line is drawn twice, once as a translucent white halo underneath.
 */

const COLORS = {
  ok: '#00C853',
  bad: '#FF1744',
  neutral: '#9E9E9E',
  label: '#212121',
  halo: '#FFFFFF',
} as const;

const HALO_WIDTH = 3.5;
const LINE_WIDTH = 1.5;
const GRID_WIDTH = 1;
const FONT_SIZE = 11;

export interface OverlayOptions {
  /** draw the base-unit grid */
  showGrid?: boolean;
  gridUnit?: number;
  /** which findings to draw */
  levels?: Array<'error' | 'warn' | 'info'>;
  /** a preset's guides — the things to look at, not the things that are wrong */
  guides?: Guideline[];
}

export function renderOverlayBody(
  tree: LayoutTree,
  findings: Finding[],
  options: OverlayOptions = {},
): string {
  const levels = options.levels ?? ['error', 'warn', 'info'];
  const wanted = new Set(levels);
  const parts: string[] = [];

  if (options.showGrid) {
    const unit = options.gridUnit ?? 8;
    for (let x = 0; x <= tree.canvas.width + 0.001; x += unit) {
      parts.push(
        `<line x1="${fmtNum(x)}" y1="0" x2="${fmtNum(x)}" y2="${fmtNum(tree.canvas.height)}" stroke="${COLORS.neutral}" stroke-width="${GRID_WIDTH}" stroke-opacity="0.25"/>`,
      );
    }
    for (let y = 0; y <= tree.canvas.height + 0.001; y += unit) {
      parts.push(
        `<line x1="0" y1="${fmtNum(y)}" x2="${fmtNum(tree.canvas.width)}" y2="${fmtNum(y)}" stroke="${COLORS.neutral}" stroke-width="${GRID_WIDTH}" stroke-opacity="0.25"/>`,
      );
    }
  }

  for (const g of options.guides ?? []) {
    parts.push(renderGuideline(g, tree));
  }

  for (const f of findings) {
    if (!wanted.has(f.level)) continue;
    for (const g of f.guidelines ?? []) {
      parts.push(renderGuideline(g, tree));
    }
  }

  return parts.join('\n');
}

function renderGuideline(g: Guideline, tree: LayoutTree): string {
  switch (g.kind) {
    case 'line': {
      const [x1, y1, x2, y2] =
        g.axis === 'x'
          ? [g.pos, g.from, g.pos, g.to]
          : [g.from, g.pos, g.to, g.pos];
      const color = COLORS[g.color];
      const dash = g.dash ? ' stroke-dasharray="6 4"' : '';
      return (
        `<line x1="${fmtNum(x1)}" y1="${fmtNum(y1)}" x2="${fmtNum(x2)}" y2="${fmtNum(y2)}" stroke="${COLORS.halo}" stroke-width="${HALO_WIDTH}" stroke-opacity="0.65"/>` +
        `<line x1="${fmtNum(x1)}" y1="${fmtNum(y1)}" x2="${fmtNum(x2)}" y2="${fmtNum(y2)}" stroke="${color}" stroke-width="${LINE_WIDTH}"${dash}/>`
      );
    }
    case 'ruler': {
      const color = COLORS.bad;
      const [x1, y1, x2, y2] =
        g.axis === 'x' ? [g.from, g.at, g.to, g.at] : [g.at, g.from, g.at, g.to];
      const midX = g.axis === 'x' ? (g.from + g.to) / 2 : g.at + 4;
      const midY = g.axis === 'x' ? g.at - 6 : (g.from + g.to) / 2;
      return (
        `<line x1="${fmtNum(x1)}" y1="${fmtNum(y1)}" x2="${fmtNum(x2)}" y2="${fmtNum(y2)}" stroke="${COLORS.halo}" stroke-width="${HALO_WIDTH}" stroke-opacity="0.65"/>` +
        `<line x1="${fmtNum(x1)}" y1="${fmtNum(y1)}" x2="${fmtNum(x2)}" y2="${fmtNum(y2)}" stroke="${color}" stroke-width="${LINE_WIDTH}"/>` +
        `<text x="${fmtNum(midX)}" y="${fmtNum(midY)}" fill="${color}" stroke="${COLORS.halo}" stroke-width="3" paint-order="stroke" font-family="monospace" font-size="${FONT_SIZE}" text-anchor="middle">${escapeXml(g.label)}</text>`
      );
    }
    case 'label': {
      const color = COLORS[g.color];
      return `<text x="${fmtNum(g.x)}" y="${fmtNum(g.y)}" fill="${color}" stroke="${COLORS.halo}" stroke-width="3" paint-order="stroke" font-family="monospace" font-size="${FONT_SIZE}">${escapeXml(g.text)}</text>`;
    }
    case 'outline': {
      const color = COLORS[g.color];
      const r = g.rect;
      return (
        `<rect x="${fmtNum(r.x)}" y="${fmtNum(r.y)}" width="${fmtNum(r.width)}" height="${fmtNum(r.height)}" fill="none" stroke="${COLORS.halo}" stroke-width="${HALO_WIDTH}" stroke-opacity="0.65"/>` +
        `<rect x="${fmtNum(r.x)}" y="${fmtNum(r.y)}" width="${fmtNum(r.width)}" height="${fmtNum(r.height)}" fill="none" stroke="${color}" stroke-width="${LINE_WIDTH}"/>`
      );
    }
    case 'grid': {
      const w = tree.canvas.width;
      const h = tree.canvas.height;
      const [x1, y1, x2, y2] = g.axis === 'x' ? [g.pos, 0, g.pos, h] : [0, g.pos, w, g.pos];
      return `<line x1="${fmtNum(x1)}" y1="${fmtNum(y1)}" x2="${fmtNum(x2)}" y2="${fmtNum(y2)}" stroke="${COLORS.neutral}" stroke-width="${GRID_WIDTH}" stroke-opacity="0.25"/>`;
    }
    case 'path': {
      const color = COLORS[g.color];
      const w = g.width ?? 1.5;
      return (
        `<path d="${g.d}" fill="none" stroke="${COLORS.halo}" stroke-width="${w + 2}" stroke-opacity="0.65"/>` +
        `<path d="${g.d}" fill="none" stroke="${color}" stroke-width="${w}"/>`
      );
    }
  }
}

/** A standalone overlay document, transparent, to be stacked over the design. */
export function renderOverlay(
  tree: LayoutTree,
  findings: Finding[],
  options: OverlayOptions = {},
): string {
  const body = renderOverlayBody(tree, findings, options);
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmtNum(tree.canvas.width)}" height="${fmtNum(tree.canvas.height)}" viewBox="0 0 ${fmtNum(tree.canvas.width)} ${fmtNum(tree.canvas.height)}">\n` +
    `<g id="vlint-guidelines" fill="none" font-family="monospace" font-size="${FONT_SIZE}">\n` +
    `${body}\n` +
    `</g>\n</svg>\n`
  );
}

/**
 * Merge the guidelines into the original design document, so a vision model
 * sees one image with the rulers drawn on it.
 *
 * The original markup is preserved: we splice before the closing tag rather
 * than re-serialising, because the design's own pixels must survive intact.
 */
export function mergeIntoDesign(designSvg: string, body: string): string {
  const group =
    `<g id="vlint-guidelines" fill="none" font-family="monospace" font-size="${FONT_SIZE}">\n${body}\n</g>`;
  const at = designSvg.lastIndexOf('</svg>');
  if (at === -1) return `${designSvg}\n${group}\n`;
  return `${designSvg.slice(0, at)}${group}\n${designSvg.slice(at)}`;
}
