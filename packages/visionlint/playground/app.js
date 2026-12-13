// The playground.
//
// The same core the terminal uses, running in the browser: the wasm module
// parses the SVG, the rules judge it, the renderer draws the guidelines.
// No bundler — the core is plain ES modules, so the browser loads them as
// they are.

import { lint, makeConfig, renderOverlay, renderOverlayBody, findPreset } from '../dist/index.js';
import { parseSvg } from '../dist/svg/index.js';
import { toTree } from '../dist/probe/parse.js';
import { beginRun, data, env, kindCounts, perfRecords, summary, timer } from './perf.js';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const design = $('design');
const frame = $('frame');
const overlay = $('overlay');
const list = $('list');
const skipped = $('skipped');
const drop = $('drop');
const stage = $('stage');

/** What is on screen right now, so the toggles can re-render without re-parsing. */
let state = null;
let wasmBytes = null;
let probeReady = false;

const VIEWPORT = { width: 1280, height: 900 };

// 性能日志与量到的东西,一条 JSON 一行,控制台里能直接看,也能被收集器捡走。
env({ url: location.href });
// 给从外面驱动这个页面的人:所有日志行(同一个数组,一直在长)。
window.__vlintPerf = { records: perfRecords() };

async function loadWasm() {
  if (wasmBytes) return wasmBytes;
  const done = timer('wasm.fetch');
  const res = await fetch('../wasm/visionlint_svg_core.wasm');
  if (!res.ok) throw new Error(`拿不到 wasm:${res.status}`);
  wasmBytes = await res.arrayBuffer();
  done({ bytes: wasmBytes.byteLength });
  return wasmBytes;
}

let fontBytes = null;

/**
 * The same face the terminal uses — Latin plus the 3755 common Chinese
 * characters. Loaded once and cached by the browser.
 */
async function loadFont() {
  if (fontBytes !== null) return fontBytes;
  const done = timer('font.fetch');
  try {
    const res = await fetch('../fonts/NotoSansSC-Regular-Subset.ttf');
    fontBytes = res.ok ? new Uint8Array(await res.arrayBuffer()) : undefined;
  } catch {
    fontBytes = undefined;
  }
  done({ bytes: fontBytes ? fontBytes.byteLength : 0 });
  return fontBytes;
}

/**
 * The probe, loaded into this page so it can measure a page inside an
 * iframe. Same script the terminal injects.
 */
async function loadProbe() {
  if (probeReady) return;
  const done = timer('probe.fetch');
  const res = await fetch('../src/probe/dom-extractor.js');
  if (!res.ok) throw new Error(`拿不到探针:${res.status}`);
  const src = await res.text();
  const el = document.createElement('script');
  el.textContent = src;
  document.head.appendChild(el);
  probeReady = typeof window.__vlintCollect === 'function';
  done({ bytes: src.length, ok: probeReady });
  if (!probeReady) throw new Error('探针没有装上');
}

/**
 * Measure a page that is already loaded in the iframe.
 *
 * Only same-origin pages can be measured this way — the browser will not let
 * a page read another origin's DOM. A cross-site URL needs the edge to
 * collect it, which needs Browser Rendering enabled on the account.
 */
async function measureFrame() {
  await loadProbe();

  let doc = null;
  let win = null;
  try {
    doc = frame.contentDocument;
    win = frame.contentWindow;
    if (!doc || !win) throw new Error('cross-origin');
    // Reading anything cross-origin throws
    void doc.documentElement.clientWidth;
  } catch {
    throw new Error('跨站网址读不到 —— 需要边缘采集(账号得先开 Browser Rendering)');
  }

  // The probe lives on this page; it measures the iframe's document.
  return window.__vlintCollect(doc, win, {});
}

/** The page's own background, as a colour string — for the log. */
function hexOf(c) {
  const h = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`;
}

async function handleUrl(raw) {
  const url = raw.trim();
  if (!url) return;
  const started = performance.now();
  beginRun({ mode: 'url', input: url });

  design.style.display = 'none';
  overlay.innerHTML = '';
  frame.hidden = false;
  frame.style.width = `${VIEWPORT.width}px`;
  frame.style.height = `${VIEWPORT.height}px`;
  // Show it before measuring. A hidden iframe is not laid out, and every
  // rectangle inside it comes back 0×0.
  canvas.style.display = 'block';

  const loaded = timer('frame.load');
  await new Promise((resolve, reject) => {
    const done = () => {
      frame.onload = null;
      frame.onerror = null;
      resolve();
    };
    frame.onload = done;
    frame.onerror = () => reject(new Error('加载不了这个网址'));
    setTimeout(() => reject(new Error('加载超时')), 30000);
    frame.src = url;
  });
  loaded();

  // A single-page app is not ready when onload fires, and it may fade in —
  // elements at opacity 0 count as invisible, so counting elements is not
  // enough. Measure, and measure again until there is something to measure.
  const deadline = Date.now() + 20000;
  let raw0 = null;
  let attempts = 0;
  let previous = -1;
  const collectDone = timer('dom.collect');
  while (Date.now() < deadline) {
    raw0 = await measureFrame();
    attempts += 1;
    // 数够了,或者数不再变了 —— 页面就是这个样子了
    if (raw0.els.length > 50 || raw0.els.length === previous) break;
    previous = raw0.els.length;
    await new Promise((r) => setTimeout(r, 300));
  }
  collectDone({
    attempts,
    elements: raw0.els.length,
    page: raw0.pageBackground ? hexOf(raw0.pageBackground) : null,
  });
  await new Promise((r) => setTimeout(r, 300));

  const treeDone = timer('tree.parse');
  const tree = toTree(raw0);
  treeDone({ nodes: tree.nodes.length });

  const lintDone = timer('lint');
  const report = lint(tree, makeConfig(), url);
  lintDone({ findings: report.findings.length, skipped: report.skipped.length });

  state = { name: url, text: '', tree, report, live: true };
  // The last run, for anyone driving this page from the outside.
  window.__vlint = { tree, report };
  const renderDone = timer('render');
  redraw();
  renderDone();

  reportData(tree, report, performance.now() - started);
}

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function handleFile(file) {
  return handleText(await file.text(), file.name);
}

async function handleText(text, name) {
  drop.style.display = 'none';
  const started = performance.now();
  beginRun({ mode: 'svg', input: name, bytes: text.length });

  const bytes = new Uint8Array(await loadWasm());
  const font = await loadFont();
  const parseDone = timer('svg.parse');
  const tree = await parseSvg(new TextEncoder().encode(text), bytes, font);
  parseDone({ nodes: tree.nodes.length });

  const lintDone = timer('lint');
  const report = lint(tree, makeConfig(), name);
  lintDone({ findings: report.findings.length, skipped: report.skipped.length });

  state = { name, text, tree, report };
  design.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  canvas.style.display = 'block';
  const renderDone = timer('render');
  redraw();
  renderDone();

  reportData(tree, report, performance.now() - started);
}

/**
 * What was measured, as data.
 *
 * The timings say how long it took; this says what was there — the tree's
 * shape, every finding with its numbers, every rule that did not run. A bug
 * report needs the measurement, not just the complaint.
 */
function reportData(tree, report, ms) {
  data('nodes', { count: tree.nodes.length, kinds: kindCounts(tree.nodes) });
  data('findings', {
    count: report.findings.length,
    items: report.findings.map((f) => ({
      rule: f.rule,
      level: f.level,
      message: f.message,
      nodes: f.nodes,
      detail: f.detail ?? null,
    })),
  });
  data('skipped', { items: report.skipped });
  if (DUMP) data('tree', { tree, nodes: tree.nodes.length });
  summary({
    ms: Math.round(ms * 1000) / 1000,
    nodes: tree.nodes.length,
    findings: report.findings.length,
    skipped: report.skipped.length,
    channel: tree.channel,
  });
}

function redraw() {
  if (!state) return;
  const cfg = makeConfig();
  const presetId = $('preset').value;
  const preset = presetId ? findPreset(presetId) : undefined;
  const options = {
    showGrid: $('grid').checked,
    gridUnit: cfg.gridUnit,
    guides: preset ? preset.guides(state.tree) : undefined,
  };

  if (state.live) {
    // The page is really there in the iframe — the guidelines go on top of it
    overlay.innerHTML = renderOverlay(state.tree, state.report.findings, options);
    render(state.report);
    return;
  }

  if ($('forai').checked) {
    // Guidelines merged into the design — the image a vision model should look at.
    const body = renderOverlayBody(state.tree, state.report.findings, options);
    overlay.innerHTML = body;
    const svg = state.text.replace('</svg>', `${body}</svg>`);
    design.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  } else {
    design.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(state.text)}`;
    overlay.innerHTML = renderOverlay(state.tree, state.report.findings, options);
  }

  render(state.report);
}

function render(report) {
  list.innerHTML = report.findings.length
    ? report.findings
        .map((f) => {
          const detail =
            f.detail && Object.keys(f.detail).length
              ? `<span class="detail">${escapeXml(JSON.stringify(f.detail))}</span>`
              : '';
          return `<div class="finding"><span class="lv ${f.level}">${f.level}</span><span class="rule">${escapeXml(f.rule)}</span><span class="msg">${escapeXml(f.message)}</span>${detail}</div>`;
        })
        .join('')
    : '<p class="empty">没有发现问题。</p>';

  skipped.innerHTML = report.skipped.length
    ? report.skipped
        .map(
          (s) =>
            `<div class="finding"><span class="rule">${escapeXml(s.rule)}</span><span class="detail">${escapeXml(s.reason)}</span></div>`,
        )
        .join('')
    : '<p class="empty">没有。</p>';
}

// ?url=<url> measures a page; ?src=<url> loads a design straight from a link.
// Both make a playground view shareable.
// ?dump=1 also prints the whole tree — a bug report wants the measurement,
// not just the complaint.
const DUMP = new URLSearchParams(location.search).get('dump') === '1';
{
  const params = new URLSearchParams(location.search);
  const page = params.get('url');
  if (page) {
    $('url').value = page;
    handleUrl(page).catch(reportError);
  }
  const src = params.get('src');
  if (src) {
    fetch(src)
      .then((r) => r.text())
      .then((text) => {
        drop.style.display = 'none';
        return handleText(text, src.split('/').pop() || 'design.svg');
      })
      .catch(reportError);
  }
}

$('go').addEventListener('click', () => {
  handleUrl($('url').value).catch(reportError);
});
$('url').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleUrl($('url').value).catch(reportError);
});

$('pick').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  if (f) handleFile(f).catch(reportError);
});

for (const id of ['preset', 'grid', 'forai']) {
  $(id).addEventListener('change', () => {
    try {
      redraw();
    } catch (err) {
      reportError(err);
    }
  });
}

['dragenter', 'dragover'].forEach((ev) =>
  stage.addEventListener(ev, (e) => {
    e.preventDefault();
    drop.classList.add('hot');
  }),
);
['dragleave', 'drop'].forEach((ev) =>
  stage.addEventListener(ev, (e) => {
    e.preventDefault();
    drop.classList.remove('hot');
  }),
);
stage.addEventListener('drop', (e) => {
  const f = e.dataTransfer?.files?.[0];
  if (!f) return;
  if (/\.html?$/i.test(f.name)) {
    handleUrl(URL.createObjectURL(f)).catch(reportError);
    return;
  }
  handleFile(f).catch(reportError);
});

function reportError(err) {
  list.innerHTML = `<p class="empty">出错了:${escapeXml(err?.message ?? err)}</p>`;
}
