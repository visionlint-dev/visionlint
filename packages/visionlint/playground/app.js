// The playground.
//
// The same core the terminal uses, running in the browser: the wasm module
// parses the SVG, the rules judge it, the renderer draws the guidelines.
// No bundler — the core is plain ES modules, so the browser loads them as
// they are.

import { lint, makeConfig, renderOverlay, renderOverlayBody, findPreset } from '../dist/index.js';
import { parseSvg } from '../dist/svg/index.js';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const design = $('design');
const overlay = $('overlay');
const list = $('list');
const skipped = $('skipped');
const drop = $('drop');
const stage = $('stage');

/** What is on screen right now, so the toggles can re-render without re-parsing. */
let state = null;
let wasmBytes = null;

async function loadWasm() {
  if (wasmBytes) return wasmBytes;
  const res = await fetch('../wasm/visionlint_svg_core.wasm');
  if (!res.ok) throw new Error(`拿不到 wasm:${res.status}`);
  wasmBytes = await res.arrayBuffer();
  return wasmBytes;
}

let fontBytes = null;

/**
 * The same face the terminal uses — Latin plus the 3755 common Chinese
 * characters. Loaded once and cached by the browser.
 */
async function loadFont() {
  if (fontBytes !== null) return fontBytes;
  try {
    const res = await fetch('../fonts/NotoSansSC-Regular-Subset.ttf');
    fontBytes = res.ok ? new Uint8Array(await res.arrayBuffer()) : undefined;
  } catch {
    fontBytes = undefined;
  }
  return fontBytes;
}

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function handleFile(file) {
  return handleText(await file.text(), file.name);
}

async function handleText(text, name) {
  drop.style.display = 'none';

  const bytes = new Uint8Array(await loadWasm());
  const font = await loadFont();
  const tree = await parseSvg(new TextEncoder().encode(text), bytes, font);

  state = { name, text, tree, report: lint(tree, makeConfig(), name) };
  design.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  canvas.style.display = 'block';
  redraw();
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

// ?src=<url> loads a design straight from a link, so a playground view can
// be shared and so it can be opened without a file picker.
{
  const src = new URLSearchParams(location.search).get('src');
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
  handleFile(f).catch(reportError);
});

function reportError(err) {
  list.innerHTML = `<p class="empty">出错了:${escapeXml(err?.message ?? err)}</p>`;
}
