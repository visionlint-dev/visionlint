import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Finding, LayoutTree, Rect, RuleConfig } from '../ir.js';
import { lint } from '../engine.js';
import { mergeIntoDesign, renderOverlayBody } from '../overlay.js';
import { collectProbe, connect, findChrome, readProbeSource, type BrowserOptions, type ProbeConfig } from '../probe/browser.js';
import { toTree } from '../probe/parse.js';
import { parseSvg } from '../svg/index.js';
import { contrastDiagram } from '../diagram.js';
import { toHex } from '../color.js';
import { labelOf } from '../tree.js';
import { applyExcludes, type ExcludeConfig } from '../excludes.js';
import { effectiveBackground } from '../rules/contrast.js';
import { checkPicture, cropScript, putScreenshot, svgScript, type Picture } from './picture.js';

/**
 * The report: a Markdown file, one picture per finding, and a JSON file for
 * the agent that has to fix it.
 *
 * Two readers, and the report is written for both:
 *
 * - **the agent** reads the numbers. Which rule, which level, which elements
 *   (selector, text, coordinates), how to reproduce.
 * - **the human** reads the pictures. A number in a table is a claim; a frame
 *   with a red box around the problem is evidence.
 *
 * The report states problems. It does not prescribe fixes — what to change,
 * or whether to change it at all, is the reader's call. What the report does
 * offer is the way to say "this one is deliberate": the known-exceptions file.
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
  only?: string[];
  skip?: string[];
  /** findings the project has already decided about */
  exclude?: ExcludeConfig;
}

export interface ReportResult {
  markdown: string;
  findings: Finding[];
  pictures: string[];
  excluded: { finding: Finding; note?: string }[];
}

/** how far the crop reaches around the element */
const PAD = 40;
/** a crop narrower than this is not a picture, it is a sliver */
const MIN_CROP_W = 120;
const MIN_CROP_H = 60;
/** how many findings get a picture */
const MAX_PICTURES = 24;
/**
 * How much of a page one screenshot may cover.
 *
 * A list of nineteen thousand companies is 175,000 CSS pixels tall; handing
 * that to the browser as one image is how the tool used to hang. The rest of
 * the page is reached by scrolling to it.
 */
const MAX_CAPTURE_HEIGHT = 12000;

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
 * For a finding that names one or two elements, that is the region — plus
 * the guideline, which for an overlap is the part that actually collides.
 * For one that names sixty-four spread over the page, the union would be the
 * whole page and the picture would say nothing — so we pick a representative
 * element instead, and the caption says how many there are.
 */
function regionOf(tree: LayoutTree, finding: Finding): Rect | null {
  if (finding.nodes.length > 2) {
    const n = tree.nodes[representative(tree, finding.nodes)];
    return n ? n.rect : null;
  }
  const rects: Rect[] = [];
  for (const i of finding.nodes) {
    const n = tree.nodes[i];
    if (n) rects.push(n.rect);
  }
  let outlines = 0;
  for (const g of finding.guidelines ?? []) {
    if (g.kind !== 'outline') continue;
    if (outlines++ >= finding.nodes.length) break;
    rects.push(g.rect);
  }
  return union(rects);
}

/**
 * Which element to show when a finding names many.
 *
 * The one with the most text: a picture of a stray "/" says nothing, a
 * picture of a sentence says what the problem looks like.
 */
function representative(tree: LayoutTree, nodes: number[]): number {
  let best = nodes[0] ?? 0;
  let bestLen = -1;
  for (const i of nodes) {
    const n = tree.nodes[i];
    if (!n) continue;
    const len = (n.text ?? '').trim().length;
    if (len > bestLen) {
      bestLen = len;
      best = i;
    }
  }
  return best;
}

/** Grow a region until it is worth cropping — a 5px wide text is not a picture. */
function expand(rect: Rect): Rect {
  const w = Math.max(rect.width, MIN_CROP_W);
  const h = Math.max(rect.height, MIN_CROP_H);
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  return { x: cx - w / 2, y: cy - h / 2, width: w, height: h };
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** What the agent needs to find an element again. */
interface ElementInfo {
  index: number;
  selector: string;
  text: string;
  rect: Rect;
  color?: string;
  background?: string;
}

function elementInfo(tree: LayoutTree, index: number): ElementInfo {
  const n = tree.nodes[index];
  if (!n) {
    return { index, selector: `元素#${index}`, text: '', rect: { x: 0, y: 0, width: 0, height: 0 } };
  }
  // 底色不是元素自己的 background(多半是透明的),是它底下真正压着的那层
  const bg = effectiveBackground(tree, index);
  return {
    index,
    selector: n.sel ?? n.id ?? `元素#${index}`,
    text: labelOf(n),
    rect: n.rect,
    color: n.color ? toHex(n.color) : undefined,
    background: bg ? toHex(bg) : undefined,
  };
}

interface FindingPictures {
  /** the problem where it is on the page */
  location?: string;
  /** the synthetic comparison (contrast) */
  diagram?: string;
  /** why there is no location picture */
  problem?: string;
}

export async function buildReport(options: ReportOptions): Promise<ReportResult> {
  const { input, outDir, cfg } = options;
  mkdirSync(outDir, { recursive: true });

  if (/\.svg$/i.test(input)) {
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
      await sleep(250);
      const state = await cdp.evaluate(
        `(() => { try { return { s: document.readyState, n: document.querySelectorAll('body *').length }; } catch (e) { return null; } })()`,
      );
      ready = !!state && state.s === 'complete' && state.n > 20;
    }
    await sleep(800);

    // 滚回顶部 —— 量到的坐标是视口坐标,滚到 0 才等于文档坐标
    await cdp.evaluate(`(() => { window.scrollTo(0, 0); return true; })()`);

    await cdp.evaluate(readProbeSource());
    const raw = await collectProbe(cdp, options.probe ?? {});
    const tree = toTree(raw as never);
    // 哪台引擎出的数 —— 两台机器的数字可以不一样,这是分辨的依据
    const ua = (raw as { userAgent?: string }).userAgent ?? '';
    const chromeVersion = /Chrome\/([\d.]+)/.exec(ua)?.[1];
    const engine = chromeVersion ? `Chrome ${chromeVersion}` : undefined;

    const linted = lint(tree, cfg, input, {
      only: options.only,
      skip: options.skip,
      extraRules: options.extraRules as never,
    });
    const { kept, excluded } = applyExcludes(linted.findings, options.exclude, input, tree);
    const findings = kept;

    const overlay = renderOverlayBody(tree, findings, { gridUnit: cfg.gridUnit });

    // 页面有多大 —— 视口只是上面一屏,页面才是整张图
    const page = (await cdp.evaluate(`(() => ({
      width: Math.max(
        document.documentElement.scrollWidth,
        document.body ? document.body.scrollWidth : 0,
        window.innerWidth
      ),
      height: Math.max(document.documentElement.scrollHeight, window.innerHeight),
      scrollY: window.scrollY
    }))()`)) as { width: number; height: number; scrollY: number };

    // 辅助线铺在文档上(absolute,高度=文档高)—— 整页截图才带得上红框
    const overlaySvg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${page.width}" height="${page.height}" ` +
      `viewBox="0 0 ${page.width} ${page.height}">${overlay}</svg>`;
    await cdp.evaluate(`(() => {
      const old = document.getElementById('__vlint_overlay');
      if (old) old.remove();
      const box = document.createElement('div');
      box.id = '__vlint_overlay';
      box.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:${page.height}px;' +
        'pointer-events:none;z-index:2147483647';
      box.innerHTML = ${JSON.stringify(overlaySvg)};
      document.body.appendChild(box);
      return true;
    })()`);
    await sleep(300);

    // 整页截图 —— 视口以下的元素也在里面
    // 页面太长时整页截图会撑爆浏览器(17 万像素高的列表页),只拍上面一段,
    // 下面的靠滚动补 —— 报告里写明只量了上面多少。
    const captureHeight = Math.min(page.height, MAX_CAPTURE_HEIGHT);
    const truncatedPage = page.height > MAX_CAPTURE_HEIGHT;
    let full = '';
    try {
      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: page.width, height: captureHeight, scale: 1 },
      });
      full = shot.result.data as string;
    } catch {
      full = '';
    }
    if (!full) {
      // 整页截图失败 —— 退回视口,靠滚动补
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      full = shot.result.data as string;
    }

    // 截图送进页面(分片)—— 裁剪在页面里做
    await putScreenshot(cdp, full);

    const pictures: FindingPictures[] = [];
    const written: string[] = [];

    for (const [i, finding] of findings.entries()) {
      if (written.length >= MAX_PICTURES) break;
      const slot: FindingPictures = {};

      const detail = finding.detail as Record<string, unknown> | undefined;
      const fgRgb = detail?.fgRgb as { r: number; g: number; b: number } | undefined;
      const bgRgb = detail?.bgRgb as { r: number; g: number; b: number } | undefined;
      if (fgRgb && bgRgb) {
        // A contrast problem is easier to see than to describe: put the current
        // colour next to a colour that would pass.
        const diagram = contrastDiagram({
          fg: fgRgb,
          bg: bgRgb,
          ratio: Number(detail!.ratio ?? 0),
          required: Number(detail!.required ?? 4.5),
          sample:
            ((detail!.samples as string[] | undefined) ?? []).sort((a, b) => b.length - a.length)[0] ??
            '示例文字',
        });
        const png = await cdp.evaluate(svgScript(diagram.svg));
        const check = checkPicture(png.stats);
        if (check.ok) {
          const name = `${String(i + 1).padStart(2, '0')}-${finding.rule}-diagram.png`;
          writeFileSync(join(outDir, name), Buffer.from(png.png.split(',')[1]!, 'base64'));
          slot.diagram = name;
          written.push(name);
        }
      }

      // 位置图:问题在页面上的哪儿
      const region = regionOf(tree, finding);
      if (region) {
        const crop = await cropFrom(cdp, page.width, expand(region));
        let check = crop ? checkPicture(crop.stats, { needsRed: true }) : { ok: false, why: '裁不到东西' };
        let data = crop;

        if (!check.ok) {
          // 整页截图里没有 —— 滚到那儿再拍一张
          const shot = await shootAt(cdp, region, viewport);
          if (shot) {
            await putScreenshot(cdp, shot.b64);
            const moved = { ...expand(region), y: expand(region).y - shot.scrollY };
            const again = await cropFrom(cdp, viewport.width, moved);
            const againCheck = again ? checkPicture(again.stats, { needsRed: true }) : { ok: false, why: '裁不到东西' };
            if (againCheck.ok) {
              data = again;
              check = againCheck;
            } else {
              check = { ok: false, why: againCheck.why ?? check.why };
            }
          }
        }

        if (data && check.ok) {
          const name = `${String(i + 1).padStart(2, '0')}-${finding.rule}.png`;
          writeFileSync(join(outDir, name), Buffer.from(data.png.split(',')[1]!, 'base64'));
          slot.location = name;
          written.push(name);
        } else {
          slot.problem = check.why ?? '这张图画不出来';
        }
      }

      pictures.push(slot);
    }

    const markdown = renderMarkdown(input, linted, tree, pictures, options, {
      viewport,
      page,
      engine,
      capturedHeight: truncatedPage ? captureHeight : undefined,
      excluded,
    });
    if (findings.length > pictures.filter((p) => p.location || p.diagram).length) {
      console.error(`(有些 finding 没画出来,报告里写了原因)`);
    }
    writeFileSync(join(outDir, 'report.md'), markdown);
    writeFileSync(join(outDir, 'findings.json'), `${JSON.stringify(reportJson(input, linted, tree, pictures, excluded), null, 2)}\n`);
    return { markdown, findings, pictures: written, excluded };
  } finally {
    cdp.close();
    proc.kill();
  }
}

/** Crop a region out of a screenshot, measured in the page. */
async function cropFrom(
  cdp: { evaluate: (expression: string) => Promise<any> },
  srcWidth: number,
  region: Rect,
): Promise<Picture | null> {
  try {
    const png = await cdp.evaluate(cropScript(region, srcWidth));
    return (png as Picture) ?? null;
  } catch {
    return null;
  }
}

/**
 * Scroll the element into view and take a picture of the viewport.
 *
 * The fallback for a page too tall to shoot in one go: the whole-page shot
 * covers only the top of it.
 */
async function shootAt(
  cdp: { evaluate: (expression: string) => Promise<any>; send: (m: string, p?: any) => Promise<any> },
  region: Rect,
  viewport: { width: number; height: number },
): Promise<{ b64: string; scrollY: number } | null> {
  try {
    const top = Math.max(0, Math.round(region.y - region.height - 120));
    await cdp.evaluate(`(() => { window.scrollTo(0, ${top}); return true; })()`);
    await sleep(250);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const scrollY = Number(await cdp.evaluate('window.scrollY')) || 0;
    return { b64: shot.result.data as string, scrollY };
  } catch {
    return null;
  }
}

/** A vector design: the picture is the design with the guidelines merged in. */
async function svgReport(options: ReportOptions): Promise<ReportResult> {
  const { input, outDir, cfg } = options;
  const { readFileSync } = await import('node:fs');
  const bytes = new Uint8Array(readFileSync(input));
  const tree = await parseSvg(bytes);
  const linted = lint(tree, cfg, input, {
    only: options.only,
    skip: options.skip,
    extraRules: options.extraRules as never,
  });
  const { kept, excluded } = applyExcludes(linted.findings, options.exclude, input, tree);
  const overlay = renderOverlayBody(tree, kept, { gridUnit: cfg.gridUnit });

  const design = readFileSync(input, 'utf8');
  const file = join(outDir, 'design-with-guidelines.svg');
  writeFileSync(file, mergeIntoDesign(design, overlay));

  const pictures: FindingPictures[] = kept.map(() => ({ location: 'design-with-guidelines.svg' }));
  const markdown = renderMarkdown(input, linted, tree, pictures, options, { excluded });
  writeFileSync(join(outDir, 'report.md'), markdown);
  writeFileSync(join(outDir, 'findings.json'), `${JSON.stringify(reportJson(input, linted, tree, pictures, excluded), null, 2)}\n`);
  return { markdown, findings: kept, pictures: ['design-with-guidelines.svg'], excluded };
}

function reportJson(
  input: string,
  report: { findings: Finding[]; skipped: { rule: string; reason: string }[]; channel?: string },
  tree: LayoutTree,
  pictures: FindingPictures[],
  excluded: { finding: Finding; note?: string }[],
): unknown {
  return {
    version: 1,
    input,
    channel: report.channel ?? tree.channel,
    viewport: tree.canvas,
    findings: report.findings.map((f, i) => ({
      rule: f.rule,
      level: f.level,
      message: f.message,
      detail: f.detail ?? {},
      elements: f.nodes.map((n) => elementInfo(tree, n)),
      pictures: pictures[i] ?? {},
    })),
    excluded: excluded.map((e) => ({
      rule: e.finding.rule,
      level: e.finding.level,
      message: e.finding.message,
      note: e.note ?? '',
    })),
    skipped: report.skipped,
  };
}

export function renderMarkdown(
  input: string,
  report: { findings: Finding[]; skipped: { rule: string; reason: string }[]; channel?: string },
  tree: LayoutTree,
  pictures: FindingPictures[],
  options: ReportOptions,
  context: {
    viewport?: { width: number; height: number };
    page?: { width: number; height: number };
    engine?: string;
    capturedHeight?: number;
    excluded?: { finding: Finding; note?: string }[];
  } = {},
): string {
  const lines: string[] = [];
  lines.push(`# ${options.title ?? `版面检查报告 · ${input}`}`);
  lines.push('');
  lines.push(
    '由 [VisionLint](https://x-cmd.com/visionlint) 生成 —— 每条都带着量出来的数字;' +
      '**示意图是问题所在位置的截图,红框标的就是问题**。',
  );
  lines.push('');

  const size =
    context.viewport && context.page
      ? `视口 ${Math.round(context.viewport.width)}×${Math.round(context.viewport.height)} · 页面 ${Math.round(context.page.width)}×${Math.round(context.page.height)}`
      : `画布 ${Math.round(tree.canvas.width)}×${Math.round(tree.canvas.height)}`;
  const capped = context.capturedHeight
    ? ` · **只量了上面 ${Math.round(context.capturedHeight)}px**`
    : '';
  const engine = context.engine ? ` · ${context.engine}` : '';
  lines.push(
    `输入 \`${input}\` · 通道 ${report.channel ?? tree.channel} · ${size}${capped}${engine} · ${report.findings.length} 处`,
  );
  lines.push('');

  if (!report.findings.length) {
    lines.push('没有发现问题。');
    lines.push('');
    return lines.join('\n');
  }

  lines.push('## 怎么处置');
  lines.push('');
  lines.push('**这份报告只提问题,不给改法** —— 怎么改、要不要改,由读这份报告的人分析决定。');
  lines.push('');
  lines.push(
    '判定某条是「有意为之的取舍」而不是缺陷,写进项目的已知例外,它就不会再报:',
  );
  lines.push('');
  lines.push('`.x-cmd/visionlint/known-exceptions.json`');
  lines.push('');
  lines.push('```json');
  lines.push('{');
  lines.push('  "exclude": [');
  const rules = rulesOf(report.findings);
  rules.forEach((rule, i) => {
    const comma = i < rules.length - 1 ? ',' : '';
    lines.push(
      `    { "pages": ["${pathFragment(input)}"], "rules": ["${rule}"], "note": "为什么接受这条" }${comma}`,
    );
  });
  lines.push('  ]');
  lines.push('}');
  lines.push('```');
  lines.push('');
  lines.push('一条规则一条 —— 接受哪条就留哪条,别的一起删掉。');
  lines.push('');
  lines.push('`note` 要写 —— 将来的人才知道这是决定还是疏忽。');
  lines.push('');

  lines.push('## 一览');
  lines.push('');
  lines.push('| 级别 | 规则 | 问题 | 元素 | 示意图 |');
  lines.push('|---|---|---|---|---|');
  for (const [i, f] of report.findings.entries()) {
    const p = pictures[i] ?? {};
    const shots = [
      p.diagram ? `[合成](./${p.diagram})` : '',
      p.location ? `[位置](./${p.location})` : '',
    ].filter(Boolean);
    lines.push(
      `| ${f.level} | \`${f.rule}\` | ${f.message} | ${f.nodes.length} | ${shots.join(' · ') || '—'} |`,
    );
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
      delete d.samples;
      lines.push(`- 数据:\`${JSON.stringify(d)}\``);
    }
    lines.push('- 处置:这一条是问题还是取舍,由读者判断;若接受,写进已知例外(见「怎么处置」)。');
    lines.push('');

    const els = f.nodes.map((n) => elementInfo(tree, n));
    if (els.length) {
      lines.push(elementTable(els));
      lines.push('');
    }

    const p = pictures[i] ?? {};
    if (p.diagram) {
      lines.push(`![现在 vs 达标](./${p.diagram})`);
      lines.push('');
    }
    if (p.location) {
      const channel = report.channel ?? tree.channel;
      const caption =
        channel === 'svg'
          ? '设计稿 + 辅助线'
          : `问题在页面上的位置${f.nodes.length > 2 ? `(共 ${f.nodes.length} 处,红框标的是其中一处)` : ''}`;
      lines.push(`![${caption}](./${p.location})`);
      lines.push('');
    }
    if (p.problem) {
      lines.push(`> 示意图没画出来:${p.problem}。坐标在上面的表里。`);
      lines.push('');
    }
  }

  if (context.excluded?.length) {
    lines.push('## 已知例外(本次已排除)');
    lines.push('');
    lines.push('| 规则 | 问题 | 为什么接受 |');
    lines.push('|---|---|---|');
    for (const e of context.excluded) {
      lines.push(`| \`${e.finding.rule}\` | ${e.finding.message} | ${e.note ?? ''} |`);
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

/** The elements a finding is about — where they are, so an agent can find them. */
export function elementTable(els: ElementInfo[]): string {
  const hasColor = els.some((e) => e.color || e.background);
  const head = hasColor
    ? '| # | 选择器 | 文字 | x | y | 宽 | 高 | 字色 | 底色 |'
    : '| # | 选择器 | 文字 | x | y | 宽 | 高 |';
  const rule = hasColor ? '|---|---|---|---|---|---|---|---|---|' : '|---|---|---|---|---|---|---|';

  const rows = els.map((e) => {
    const cells = [
      String(e.index),
      `\`${e.selector}\``,
      e.text ? escapeCell(e.text) : '',
      String(Math.round(e.rect.x)),
      String(Math.round(e.rect.y)),
      String(Math.round(e.rect.width)),
      String(Math.round(e.rect.height)),
    ];
    if (hasColor) cells.push(e.color ?? '', e.background ?? '');
    return `| ${cells.join(' | ')} |`;
  });

  if (els.length > 2) {
    return [
      '<details>',
      `<summary>涉及的元素(${els.length} 个)—— 点开看它们在哪</summary>`,
      '',
      head,
      rule,
      ...rows,
      '',
      '</details>',
    ].join('\n');
  }
  return [head, rule, ...rows].join('\n');
}

/** A cell must not break the table. */
function escapeCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function rulesOf(findings: Finding[]): string[] {
  return [...new Set(findings.map((f) => f.rule))];
}

/** A path fragment of the URL — the way the known-exceptions file names pages. */
function pathFragment(input: string): string {
  try {
    const u = new URL(input);
    return `${u.pathname}${u.search}`;
  } catch {
    return input;
  }
}
