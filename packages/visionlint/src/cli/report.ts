import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Finding, LayoutTree, Rect, RuleConfig } from '../ir.js';
import { lint } from '../engine.js';
import { renderOverlay } from '../overlay.js';
import { connect, findChrome, readProbeSource, type BrowserOptions, type ProbeConfig } from '../probe/browser.js';
import { toTree } from '../probe/parse.js';
import { parseSvg } from '../svg/index.js';
import { contrastDiagram } from '../diagram.js';

/**
 * The report: a Markdown file plus one annotated picture per finding.
 *
 * A number in a table is a claim; a picture with a red box around the problem
 * is evidence. The report has both — the picture cropped to where the problem
 * actually is, with the guidelines drawn on top.
 *
 * The Markdown half is for agents; the pictures are for the humans deciding
 * whether this tool is worth anything.
 */

export interface ReportOptions {
  input: string;
  outDir: string;
  cfg: RuleConfig;
  browser?: BrowserOptions;
  probe?: ProbeConfig;
  title?: string;
  /** rules loaded from outside the package */
  extraRules?: unknown[];
}

export interface ReportResult {
  markdown: string;
  findings: Finding[];
  pictures: string[];
}

const PAD = 40;

function union(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * The region a finding is about.
 *
 * For a finding that names one or two elements, that is the region. For one
 * that names sixty-four spread over the page, the union would be the whole
 * page and the picture would say nothing — so we show a representative one
 * instead, and the caption says how many there are.
 */
function regionOf(tree: LayoutTree, finding: Finding): Rect | null {
  const limit = finding.nodes.length <= 2 ? finding.nodes.length : 1;
  const rects: Rect[] = [];
  for (const i of finding.nodes.slice(0, limit)) {
    const n = tree.nodes[i];
    if (n) rects.push(n.rect);
  }
  let outlines = 0;
  for (const g of finding.guidelines ?? []) {
    if (g.kind !== 'outline') continue;
    if (outlines++ >= limit) break;
    rects.push(g.rect);
  }
  return union(rects);
}

export async function buildReport(options: ReportOptions): Promise<ReportResult> {
  const { input, outDir, cfg } = options;
  mkdirSync(outDir, { recursive: true });

  const isSvg = /\.svg$/i.test(input);

  if (isSvg) {
    return svgReport(options);
  }

  const browser = options.browser ?? {};
  const chromePath = findChrome(browser.chromePath);
  const viewport = browser.viewport ?? { width: 1280, height: 900 };
  const { cdp, proc } = await connect(chromePath, browser);

  try {
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: viewport.width < 700,
    });
    await cdp.send('Page.navigate', { url: input });

    // 等页面真的渲染出来 —— SPA 在 onload 时还没有内容
    const deadline = Date.now() + 20000;
    let ready = false;
    while (Date.now() < deadline && !ready) {
      await new Promise((r) => setTimeout(r, 250));
      const state = await cdp.evaluate(
        `(() => { try { return { s: document.readyState, n: document.querySelectorAll('body *').length }; } catch (e) { return null; } })()`,
      );
      ready = !!state && state.s === 'complete' && state.n > 20;
    }
    await new Promise((r) => setTimeout(r, 800));

    await cdp.evaluate(readProbeSource());
    const raw = await cdp.evaluate(
      `__vlintCollect(document, window, ${JSON.stringify(options.probe ?? {})})`,
    );
    const tree = toTree(raw as never);

    const report = lint(tree, cfg, input, { extraRules: options.extraRules as never });
    const overlay = renderOverlay(tree, report.findings, { gridUnit: cfg.gridUnit });

    // 把辅助线铺在页面上,再截图 —— 截图里就带着标记
    await cdp.evaluate(`(() => {
      const old = document.getElementById('__vlint_overlay');
      if (old) old.remove();
      const box = document.createElement('div');
      box.id = '__vlint_overlay';
      box.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647';
      box.innerHTML = ${JSON.stringify(overlay)};
      document.body.appendChild(box);
      return true;
    })()`);
    await new Promise((r) => setTimeout(r, 300));

    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const b64 = shot.result.data as string;

    const pictures: string[] = [];
    const MAX_PICTURES = 24;
    for (const [i, finding] of report.findings.entries()) {
      if (pictures.length >= MAX_PICTURES) break;
      const name = `${String(i + 1).padStart(2, '0')}-${finding.rule}.png`;
      let png: string | null = null;

      // A contrast problem is easier to see than to describe: put the current
      // colour next to the colour that would pass.
      const detail = finding.detail as Record<string, unknown> | undefined;
      const fgRgb = detail?.fgRgb as { r: number; g: number; b: number } | undefined;
      const bgRgb = detail?.bgRgb as { r: number; g: number; b: number } | undefined;
      if (fgRgb && bgRgb) {
        const diagram = contrastDiagram({
          fg: fgRgb,
          bg: bgRgb,
          ratio: Number(detail!.ratio ?? 0),
          required: Number(detail!.required ?? 4.5),
          sample:
            ((detail!.samples as string[] | undefined) ?? []).sort((a, b) => b.length - a.length)[0] ??
            '示例文字',
        });
        png = await cdp.evaluate(svgToPng(diagram.svg));
      } else {
        const region = regionOf(tree, finding);
        if (region) png = await cdp.evaluate(cropScript(b64, region, viewport.width));
      }
      if (!png) continue;
      writeFileSync(join(outDir, name), Buffer.from(png.split(',')[1]!, 'base64'));
      pictures.push(name);
    }

    const markdown = renderMarkdown(input, report, tree, pictures, options.title);
    if (report.findings.length > pictures.length) {
      console.error(`(只画了前 ${pictures.length} 张示意图,共 ${report.findings.length} 处)`);
    }
    writeFileSync(join(outDir, 'report.md'), markdown);
    return { markdown, findings: report.findings, pictures };
  } finally {
    cdp.close();
    proc.kill();
  }
}

/** A vector design: the picture is the design with the guidelines merged in. */
async function svgReport(options: ReportOptions): Promise<ReportResult> {
  const { input, outDir, cfg } = options;
  const { readFileSync } = await import('node:fs');
  const bytes = new Uint8Array(readFileSync(input));
  const tree = await parseSvg(bytes);
  const report = lint(tree, cfg, input, { extraRules: options.extraRules as never });
  const overlay = renderOverlay(tree, report.findings, { gridUnit: cfg.gridUnit });

  const design = readFileSync(input, 'utf8');
  const merged = design.replace(/<\/svg>\s*$/, `${overlay}</svg>`);
  const file = join(outDir, 'design-with-guidelines.svg');
  writeFileSync(file, merged);

  const markdown = renderMarkdown(input, report, tree, ['design-with-guidelines.svg'], options.title);
  writeFileSync(join(outDir, 'report.md'), markdown);
  return { markdown, findings: report.findings, pictures: ['design-with-guidelines.svg'] };
}

/**
 * Crop the screenshot to the region and scale it up, in the page.
 *
 * The screenshot is at device scale 1, so blowing it up makes it soft; the
 * guidelines drawn on top are vector, so they stay sharp. That is the point:
 * the box around the problem is what the reader needs to see.
 */
function cropScript(b64: string, region: Rect, vw: number): string {
  const x = Math.max(0, Math.round(region.x - PAD));
  const y = Math.max(0, Math.round(region.y - PAD));
  const w = Math.min(vw - x, Math.round(region.width + PAD * 2));
  const h = Math.min(900 - y, Math.round(region.height + PAD * 2));
  const scale = Math.min(3, Math.max(1, 620 / Math.max(1, w)));

  return `(async () => {
    const img = new Image();
    img.src = 'data:image/png;base64,${b64}';
    await img.decode();
    const s = img.width / ${vw};
    const c = document.createElement('canvas');
    c.width = Math.round(${w} * s * ${scale});
    c.height = Math.round(${h} * s * ${scale});
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, Math.round(${x} * s), Math.round(${y} * s), Math.round(${w} * s), Math.round(${h} * s),
                0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  })()`;
}

/** Render an SVG string to a PNG data URL, in the page. */
function svgToPng(svg: string): string {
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
    return c.toDataURL('image/png');
  })()`;
}

function renderMarkdown(
  input: string,
  report: { findings: Finding[]; skipped: { rule: string; reason: string }[]; channel?: string },
  tree: LayoutTree,
  pictures: string[],
  title?: string,
): string {
  const lines: string[] = [];
  lines.push(`# ${title ?? `版面检查报告 · ${input}`}`);
  lines.push('');
  lines.push(
    '由 [VisionLint](https://x-cmd.com/visionlint) 生成 —— 每条都带着量出来的数字;' +
      '**示意图是问题所在位置的截图,红框标的就是问题**。',
  );
  lines.push('');
  lines.push(
    `输入 \`${input}\` · 通道 ${report.channel ?? tree.channel} · ` +
      `画布 ${Math.round(tree.canvas.width)}×${Math.round(tree.canvas.height)} · ` +
      `${report.findings.length} 处`,
  );
  lines.push('');

  if (!report.findings.length) {
    lines.push('没有发现问题。');
    return lines.join('\n');
  }

  lines.push('## 一览');
  lines.push('');
  lines.push('| 级别 | 规则 | 问题 | 元素 |');
  lines.push('|---|---|---|---|');
  for (const f of report.findings) {
    lines.push(`| ${f.level} | \`${f.rule}\` | ${f.message} | ${f.nodes.length} |`);
  }
  lines.push('');

  lines.push('## 逐条');
  lines.push('');
  for (const [i, f] of report.findings.entries()) {
    lines.push(`### ${i + 1}. ${f.message}`);
    lines.push('');
    lines.push(`- 规则:\`${f.rule}\` · 级别 \`${f.level}\` · 涉及 ${f.nodes.length} 个元素`);
    if (f.detail) {
      const d = { ...f.detail } as Record<string, unknown>;
      delete (d as Record<string, unknown>).samples;
      lines.push(`- 数据:\`${JSON.stringify(d)}\``);
    }
    const pic = pictures[i];
    if (pic) {
      lines.push('');
      lines.push(`![${f.rule}](./${pic})`);
    }
    lines.push('');
  }

  if (report.skipped.length) {
    lines.push('## 没跑的规则');
    lines.push('');
    lines.push('| 规则 | 原因 |');
    lines.push('|---|---|');
    for (const s of report.skipped) lines.push(`| \`${s.rule}\` | ${s.reason} |`);
    lines.push('');
  }

  return lines.join('\n');
}
