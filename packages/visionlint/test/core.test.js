import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fmtNum,
  escapeXml,
  lint,
  makeConfig,
  renderOverlay,
  applyIgnores,
  IR_VERSION,
} from '../dist/index.js';

function node(index, over = {}) {
  return {
    index,
    id: over.id ?? `n${index}`,
    kind: over.kind ?? 'rect',
    rect: over.rect ?? { x: 0, y: 0, width: 10, height: 10 },
    parent: over.parent ?? null,
    children: over.children ?? [],
    z: index,
    ...over,
  };
}

function tree(nodes, channel = 'svg', capabilities = {}) {
  return {
    version: IR_VERSION,
    channel,
    canvas: { width: 400, height: 300 },
    capabilities: {
      textMetrics: true,
      computedStyle: true,
      semantics: true,
      scrollers: true,
      transform: true,
      occlusion: true,
      ...capabilities,
    },
    nodes,
  };
}

test('fmtNum normalises the things that break golden files', () => {
  assert.equal(fmtNum(20), '20');
  assert.equal(fmtNum(20.0), '20');
  assert.equal(fmtNum(19.999999), '20');
  assert.equal(fmtNum(-0), '0');
  assert.equal(fmtNum(0.1 + 0.2), '0.3');
  assert.equal(fmtNum(1e-7), '0');
  assert.equal(fmtNum(3.5), '3.5');
  assert.equal(fmtNum(Infinity), '0');
});

test('escapeXml handles the five characters that break a document', () => {
  assert.equal(escapeXml('a&b<c>d"e\'f'), 'a&amp;b&lt;c&gt;d&quot;e&apos;f');
});

test('align groups by parent and kind, not by global coordinates', () => {
  // Two unrelated groups. The first has a clear majority (3 of 4) with one
  // member off; the second is a different kind, so it is a different group
  // even though it shares the same parent.
  const nodes = [
    node(0, { rect: { x: 32, y: 0, width: 10, height: 10 } }),
    node(1, { rect: { x: 32, y: 20, width: 10, height: 10 } }),
    node(2, { rect: { x: 32, y: 40, width: 10, height: 10 } }),
    node(3, { rect: { x: 35.5, y: 60, width: 10, height: 10 }, id: 'off' }),
    node(4, { kind: 'image', rect: { x: 200, y: 0, width: 10, height: 10 } }),
    node(5, { kind: 'image', rect: { x: 200, y: 20, width: 10, height: 10 } }),
    node(6, { kind: 'image', rect: { x: 200, y: 40, width: 10, height: 10 } }),
  ];
  const report = lint(tree(nodes), makeConfig(), 'x.svg');
  const align = report.findings.filter((f) => f.rule === 'align');
  assert.equal(align.length, 1, 'only the misaligned member is reported');
  assert.equal(align[0].nodes[0], 3);
  assert.match(align[0].message, /3\.5px/);
});

test('align stays quiet when there is no majority', () => {
  // two aligned, one off: 2/3 is below the 0.7 mode ratio, so nothing is reported
  const nodes = [
    node(0, { rect: { x: 32, y: 0, width: 10, height: 10 } }),
    node(1, { rect: { x: 32, y: 20, width: 10, height: 10 } }),
    node(2, { rect: { x: 99, y: 40, width: 10, height: 10 } }),
  ];
  const report = lint(tree(nodes), makeConfig(), 'x.svg');
  assert.equal(report.findings.filter((f) => f.rule === 'align').length, 0);
});

test('overlap uses line boxes, not the union of them', () => {
  // An inline element that wraps: its bounding box is a wide empty band that
  // the other text sits inside without touching it.
  const a = node(0, {
    kind: 'link',
    text: '腾讯云 DNSPod',
    rect: { x: 804, y: 2307, width: 430, height: 48 },
    rects: [
      { x: 1200, y: 2307, width: 34, height: 20 },
      { x: 804, y: 2335, width: 86, height: 20 },
    ],
  });
  const b = node(1, {
    kind: 'link',
    text: 'Namecheap',
    rect: { x: 984, y: 2335, width: 92, height: 20 },
    rects: [{ x: 984, y: 2335, width: 92, height: 20 }],
  });
  const report = lint(tree([a, b], 'dom'), makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'overlap').length, 0);
});

test('overlap still reports text that genuinely sits on text', () => {
  const a = node(0, {
    kind: 'link',
    text: '价格',
    rect: { x: 20, y: 20, width: 28, height: 16 },
    rects: [{ x: 20, y: 20, width: 28, height: 16 }],
  });
  const b = node(1, {
    kind: 'link',
    text: '对比',
    rect: { x: 25, y: 22, width: 28, height: 16 },
    rects: [{ x: 25, y: 22, width: 28, height: 16 }],
  });
  const report = lint(tree([a, b], 'dom'), makeConfig(), 'x.html');
  const overlaps = report.findings.filter((f) => f.rule === 'overlap');
  assert.equal(overlaps.length, 1);
  assert.equal(overlaps[0].level, 'error');
});

test('ancestors are not overlap', () => {
  const parent = node(0, { kind: 'link', text: '卡片标题', rect: { x: 0, y: 0, width: 100, height: 40 } });
  const child = node(1, {
    kind: 'link',
    text: '子标题',
    parent: 0,
    rect: { x: 10, y: 10, width: 40, height: 16 },
    rects: [{ x: 10, y: 10, width: 40, height: 16 }],
  });
  parent.children = [1];
  const report = lint(tree([parent, child], 'dom'), makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'overlap').length, 0);
});

test('a rule whose channel lacks the capability is skipped, not passed', () => {
  const report = lint(tree([node(0)], 'svg', { semantics: false }), makeConfig(), 'x.svg');
  const tap = report.skipped.find((s) => s.rule === 'tap');
  assert.ok(tap, 'tap is listed as skipped');
  assert.match(tap.reason, /semantics/);
});

test('the grid rule does not run on the dom channel', () => {
  const report = lint(tree([node(0)], 'dom'), makeConfig(), 'x.html');
  assert.ok(report.skipped.find((s) => s.rule === 'grid'));
});

test('the same input always produces the same report', () => {
  const nodes = [
    node(0, { rect: { x: 32, y: 0, width: 10, height: 10 } }),
    node(1, { rect: { x: 32, y: 20, width: 10, height: 10 } }),
    node(2, { rect: { x: 35.5, y: 40, width: 10, height: 10 } }),
  ];
  const a = lint(tree(nodes), makeConfig(), 'x.svg');
  const b = lint(tree(nodes), makeConfig(), 'x.svg');
  assert.deepEqual(a, b);
});

test('the overlay is byte-identical across runs', () => {
  const nodes = [
    node(0, { rect: { x: 32, y: 0, width: 10, height: 10 } }),
    node(1, { rect: { x: 35.5, y: 20, width: 10, height: 10 } }),
  ];
  const report = lint(tree(nodes), makeConfig(), 'x.svg');
  assert.equal(renderOverlay(tree(nodes), report.findings), renderOverlay(tree(nodes), report.findings));
});

test('exemptions are data and remove findings', () => {
  const nodes = [
    node(0, { kind: 'link', text: '价格', sel: 'a.price', rect: { x: 20, y: 20, width: 28, height: 16 } }),
    node(1, { kind: 'link', text: '对比', sel: 'a.other', rect: { x: 25, y: 22, width: 28, height: 16 } }),
  ];
  const t = tree(nodes, 'dom');
  const report = lint(t, makeConfig(), 'x.html');
  assert.ok(report.findings.some((f) => f.rule === 'overlap'));

  const kept = applyIgnores(report.findings, { ignore: [{ rule: 'overlap', selector: 'a.price' }] }, 'x.html', t);
  assert.equal(kept.filter((f) => f.rule === 'overlap').length, 0);
});
