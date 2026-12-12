import { adjustForContrast, contrastRatio, toHex, type Rgb } from './color.js';
import { escapeXml, fmtNum } from './format.js';

/**
 * Synthetic diagrams.
 *
 * A screenshot shows *where* the problem is; a diagram shows *what the problem
 * is*. Contrast is the case where the second matters most — the offending text
 * is dim, and "dim" does not read in a crop of a dark page. So we put the
 * current colour next to the colour that would pass, and let the eye do the
 * rest.
 */

export interface ContrastDiagram {
  svg: string;
}

/**
 * "Now" versus "what it would take", side by side.
 */
export function contrastDiagram(opts: {
  fg: Rgb;
  bg: Rgb;
  ratio: number;
  required: number;
  sample: string;
  label?: string;
}): ContrastDiagram {
  const { fg, bg, ratio, required, sample } = opts;
  const fixed = adjustForContrast(fg, bg, required);
  const fixedRatio = contrastRatio(fixed, bg);

  const W = 520;
  const rowH = 118;
  const H = rowH * 2 + 46;
  const text = sample.length > 18 ? `${sample.slice(0, 18)}…` : sample;

  // 标签在色块外面 —— 用背景色画在背景上等于没画
  const row = (y: number, color: Rgb, bgColor: Rgb, r: number, title: string, ok: boolean) => `
    <text x="0" y="${y - 8}" fill="#6E6A66" font-family="ui-monospace, monospace" font-size="12">${escapeXml(title)}</text>
    <rect x="0" y="${y}" width="${W}" height="${rowH - 14}" rx="10" fill="${toHex(bgColor)}"/>
    <text x="18" y="${y + 56}" fill="${toHex(color)}" font-family="ui-sans-serif, sans-serif" font-size="24">${escapeXml(text)}</text>
    <text x="${W - 18}" y="${y + 56}" text-anchor="end" fill="${toHex(color)}" font-family="ui-monospace, monospace" font-size="17">${fmtNum(r)}:1</text>
    <text x="${W - 18}" y="${y + 26}" text-anchor="end" fill="${ok ? '#00A650' : '#E0203A'}" font-family="ui-monospace, monospace" font-size="13" font-weight="700">${ok ? 'PASS' : 'FAIL'}</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="ui-sans-serif, sans-serif">
  <rect width="${W}" height="${H}" fill="#ffffff"/>
  ${row(30, fg, bg, ratio, `现在 ${toHex(fg)} on ${toHex(bg)} —— 要 ${required}:1`, false)}
  ${row(30 + rowH + 6, fixed, bg, fixedRatio, `达标示例 ${toHex(fixed)} on ${toHex(bg)}`, true)}
</svg>`;

  return { svg };
}
