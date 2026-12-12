import type { Rect } from '../ir.js';

/**
 * Pictures for the report, and the check that keeps them honest.
 *
 * A blank picture is worse than no picture: it looks like evidence and proves
 * nothing. A report full of empty frames reads as "nothing to see here" and
 * sends the reader away with the wrong conclusion.
 *
 * So every picture is measured before it is written: how many colours it
 * holds, how much of it is drawn on, and whether the red annotation box is
 * actually inside it. A picture that fails the check is not written — the
 * report says why instead.
 */

export interface PictureStats {
  /** how many different colours the picture holds */
  distinct: number;
  /** pixels close to the red the annotation is drawn in */
  red: number;
  /** share of the picture that differs from its corner */
  ink: number;
  width: number;
  height: number;
}

export interface Picture {
  /** a PNG data URL */
  png: string;
  stats: PictureStats;
}

/**
 * Measure the canvas that was just drawn.
 *
 * Runs in the page, because that is where the canvas is.
 */
const MEASURE = `
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const colors = new Set();
  let red = 0, ink = 0;
  const br = d[0], bg = d[1], bb = d[2];
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gg = d[i + 1], b2 = d[i + 2];
    colors.add(((r >> 4) << 8) | ((gg >> 4) << 4) | (b2 >> 4));
    if (r > 180 && gg < 110 && b2 < 130) red++;
    if (Math.abs(r - br) + Math.abs(gg - bg) + Math.abs(b2 - bb) > 40) ink++;
  }
  const n = c.width * c.height;
  return {
    png: c.toDataURL('image/png'),
    stats: { distinct: colors.size, red, ink: n ? ink / n : 0, width: c.width, height: c.height },
  };
`;

/**
 * Put a screenshot into the page, in pieces.
 *
 * A tall page's screenshot is megabytes of base64, and a message that size
 * hangs the connection — the same failure the probe's result had. So it goes
 * in 200 KB at a time and waits in the page for the crop to use.
 */
export async function putScreenshot(cdp: { evaluate: (expression: string) => Promise<any> }, b64: string): Promise<void> {
  await cdp.evaluate(`(() => { window.__vlintShot = ''; return true; })()`);
  const CHUNK = 200_000;
  for (let i = 0; i < b64.length; i += CHUNK) {
    await cdp.evaluate(`window.__vlintShot += ${JSON.stringify(b64.slice(i, i + CHUNK))}`);
  }
}

/**
 * Crop a region out of a screenshot and measure it.
 *
 * The screenshot waits in the page (see putScreenshot). `srcWidth` is the
 * width of the source image in CSS pixels — the full-page shot is as wide as
 * the page, the viewport shot as wide as the window. The region is in the
 * same CSS pixels, measured from the top left of the source.
 */
export function cropScript(region: Rect, srcWidth: number): string {
  return `(async () => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + window.__vlintShot;
    await img.decode();
    const s = img.width / ${srcWidth};
    const x = Math.max(0, Math.round(${region.x} * s));
    const y = Math.max(0, Math.round(${region.y} * s));
    const w = Math.min(img.width - x, Math.round(${region.width} * s));
    const h = Math.min(img.height - y, Math.round(${region.height} * s));
    if (w < 8 || h < 8) return null;
    const scale = Math.min(3, Math.max(1, 620 / Math.max(1, ${region.width})));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
    ${MEASURE}
  })()`;
}

/** Render an SVG string to a PNG and measure it. */
export function svgScript(svg: string): string {
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  return `(async () => {
    const img = new Image();
    img.src = ${JSON.stringify(url)};
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width * 2;
    c.height = img.height * 2;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    ${MEASURE}
  })()`;
}

export interface PictureCheck {
  ok: boolean;
  /** why the picture was rejected */
  why?: string;
}

/**
 * Is this picture worth showing?
 *
 * A picture of a problem has to show the problem: something has to be drawn,
 * and the annotation box has to be in it. A crop of empty background fails
 * both, and that is exactly the picture that used to get written.
 */
export function checkPicture(stats: PictureStats, opts: { needsRed?: boolean } = {}): PictureCheck {
  if (stats.width < 60 || stats.height < 24) {
    return { ok: false, why: `图太小(${stats.width}×${stats.height})` };
  }
  if (stats.distinct < 3) {
    return { ok: false, why: '整张图一个颜色 —— 裁到了空白处' };
  }
  if (stats.ink < 0.0005) {
    return { ok: false, why: '图里没有内容' };
  }
  if (opts.needsRed && stats.red < 12) {
    return { ok: false, why: '图里没有红框 —— 裁的位置不对' };
  }
  return { ok: true };
}
