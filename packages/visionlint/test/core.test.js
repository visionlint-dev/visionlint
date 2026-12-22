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

test('a fixed drawer parked off-screen does not overflow the page', () => {
  // The drawer is fixed and sits past the right edge. It is out of the flow,
  // so it cannot make the document scroll — reporting it as an overflow is a
  // false positive. (Found on x-cmd.com/nameprice.)
  const nodes = [
    node(0, { rect: { x: 20, y: 20, width: 200, height: 40 } }),
    node(1, { position: 'fixed', rect: { x: 1280, y: 0, width: 520, height: 900 } }),
    node(2, { parent: 1, rect: { x: 1280, y: 0, width: 520, height: 56 } }),
    node(3, { parent: 2, rect: { x: 1300, y: 14, width: 50, height: 28 } }),
  ];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  const overflow = report.findings.filter((f) => f.rule === 'overflow');
  assert.equal(overflow.length, 0, 'a fixed subtree cannot overflow the document');
});

test('real overflow is still reported', () => {
  // the test canvas is 400 wide
  const nodes = [node(0, { rect: { x: 350, y: 20, width: 300, height: 40 } })];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  const overflow = report.findings.filter((f) => f.rule === 'overflow');
  assert.equal(overflow.length, 1);
  assert.match(overflow[0].message, /超出屏幕 250px/);
});

test('a small target with room around it passes WCAG 2.5.8', () => {
  // The spacing exception: a 24px circle centred on the target touches
  // nothing else. (These are the header links of x-cmd.com/nameprice.)
  const nodes = [
    node(0, { kind: 'link', isControl: true, text: '跑分文档', sel: 'a.gh-link', rect: { x: 1066, y: 14, width: 56, height: 23 } }),
    node(1, { kind: 'link', isControl: true, text: '指南', sel: 'a.gh-link', rect: { x: 1136, y: 14, width: 28, height: 23 } }),
    node(2, { kind: 'link', isControl: true, text: 'EN', sel: 'a.lang-toggle', rect: { x: 1178, y: 14, width: 30, height: 23 } }),
  ];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'tap').length, 0);
});

test('a small target crowded by its neighbour is reported', () => {
  // 16x16 icons 4px apart: the 24px circle centred on one hits the other,
  // so the spacing exception does not apply.
  const nodes = [
    node(0, { kind: 'link', isControl: true, text: 'a', sel: 'a.x', rect: { x: 100, y: 14, width: 16, height: 16 } }),
    node(1, { kind: 'link', isControl: true, text: 'b', sel: 'a.y', rect: { x: 120, y: 14, width: 16, height: 16 } }),
  ];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  const tap = report.findings.filter((f) => f.rule === 'tap');
  assert.equal(tap.length, 1);
  assert.match(tap[0].message, /宽只有 16|高只有 16/);
});

test('an inline element that wrapped to the next line is not a misalignment', () => {
  // Three code chips on one line, the fourth wrapped. Its top is lower
  // because of the text flow, not because the author misplaced it.
  // (This is x-cmd.com/nameprice/guide/taken.)
  const nodes = [
    node(0, { kind: 'unknown', text: 'quartz', display: 'inline', parent: 4, rect: { x: 764, y: 544, width: 62, height: 19 } }),
    node(1, { kind: 'unknown', text: 'quartzly', display: 'inline', parent: 4, rect: { x: 850, y: 544, width: 79, height: 19 } }),
    node(2, { kind: 'unknown', text: 'nimbus', display: 'inline', parent: 4, rect: { x: 934, y: 544, width: 62, height: 19 } }),
    node(3, { kind: 'unknown', text: 'nimbuslab', display: 'inline', parent: 4, rect: { x: 332, y: 572, width: 88, height: 19 } }),
    node(4, { kind: 'unknown', text: '名字的核心是', display: 'block', rect: { x: 332, y: 539, width: 685, height: 56 } }),
  ];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'align-top').length, 0);
});

// ---- iconbase 上量出来的三处(#31 那一轮) ----

test('a block heading does not cover a button pinned to the right', () => {
  // The heading is a block: its element box spans the column, but its TEXT
  // sits at the left. Reporting "the heading covers the button" is a false
  // positive — the text never reaches that far.
  // (x-cmd.com/iconbase/compose: the prompt box's heading and its copy button.)
  const nodes = [
    node(0, {
      kind: 'text',
      text: '可直接粘给 agent',
      // the block's own box: the full column
      rect: { x: 40, y: 380, width: 360, height: 24 },
      // the text's line boxes: only where the words are
      rects: [{ x: 40, y: 380, width: 110, height: 24 }],
    }),
    node(1, { kind: 'text', text: '复制', rect: { x: 350, y: 384, width: 40, height: 20 } }),
  ];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'overlap').length, 0);
});

test('a link inside a sentence is not a tap-target defect', () => {
  // WCAG 2.5.8 has an exception for targets that sit in a sentence: their
  // size is bounded by the line height. (x-cmd.com/iconbase/compose has one
  // in the paragraph under the recipe cards.)
  const nodes = [
    node(0, { kind: 'text', text: '图标 id 在 ', rect: { x: 100, y: 100, width: 90, height: 18 }, parent: 2 }),
    node(1, {
      kind: 'text',
      text: 'search-index.json',
      rect: { x: 195, y: 100, width: 120, height: 17 },
      parent: 2,
      isControl: true,
      display: 'inline',
    }),
    node(2, { kind: 'text', text: '图标 id 在 search-index.json 里查', rect: { x: 100, y: 100, width: 300, height: 18 } }),
  ];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'tap').length, 0);
});

test('text cut with an ellipsis is on purpose', () => {
  // A name that is too long for its cell is clipped with an ellipsis. That is
  // the design, not content lost. (x-cmd.com/iconbase's icon grid.)
  const nodes = [
    node(0, {
      kind: 'text',
      text: 'PostgreSQL(自绘抽象符号,非官方标识)',
      rect: { x: 20, y: 20, width: 90, height: 18 },
      scrollWidth: 260,
      clientWidth: 90,
      overflowX: 'hidden',
      textOverflow: 'ellipsis',
    }),
  ];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'truncated').length, 0);
});

test('text hidden from view is not reported as cut', () => {
  // A heading kept for screen readers and search engines only: clipped to a
  // 1px box. Nobody can see it, so it cannot be "cut".
  const nodes = [
    node(0, {
      kind: 'text',
      text: '人与职业分类的图标',
      rect: { x: 0, y: 0, width: 1, height: 1 },
      scrollWidth: 180,
      clientWidth: 1,
      overflowX: 'hidden',
    }),
  ];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'truncated').length, 0);
});

// ---- 找更多 bug:无障碍与页面级 ----

test('a button with no accessible name is reported', () => {
  // A colour swatch with nothing in it: a screen reader says "button" and
  // stops there. (x-cmd.com/iconbase/editor has nine of these.)
  const nodes = [
    node(0, { kind: 'button', sel: 'button.ink-dot', isControl: true, accName: '', rect: { x: 10, y: 10, width: 18, height: 18 } }),
  ];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'a11y-name').length, 1);
});

test('a named button is not reported', () => {
  const nodes = [
    node(0, { kind: 'button', sel: 'button.copy', isControl: true, accName: '复制', rect: { x: 10, y: 10, width: 40, height: 24 } }),
  ];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'a11y-name').length, 0);
});

test('a form control with no label is reported', () => {
  // The search box on the icon library's home page: a screen reader reads
  // "edit" and the user does not know what to type in it.
  const nodes = [
    node(0, { kind: 'unknown', sel: 'input#q2', isField: true, labelled: false, rect: { x: 10, y: 10, width: 200, height: 30 } }),
  ];
  const report = lint(tree(nodes, 'dom'), makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'a11y-field').length, 1);
});

test('a page without a canonical link is reported', () => {
  const t = { ...tree([], 'dom'), doc: { title: '厨师图标 · Chef | iconbase' } };
  const report = lint(t, makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'page-canonical').length, 1);
  assert.equal(report.findings.filter((f) => f.rule === 'page-title').length, 0);
});

test('a noindex page is not asked for a canonical', () => {
  // An internal page says "do not index me" — it does not need the
  // search-engine furniture.
  const t = {
    ...tree([], 'dom'),
    doc: { title: '自研图标评分', robots: 'noindex, nofollow' },
  };
  const report = lint(t, makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'page-canonical').length, 0);
  assert.equal(report.findings.filter((f) => f.rule === 'page-description').length, 0);
});

// ---- SEO 那一族 ----

test('a title that is too long is reported', () => {
  // The results page cuts a long title off; the rest is invisible.
  const t = {
    ...tree([], 'dom'),
    doc: { title: 'x'.repeat(90) },
  };
  const report = lint(t, makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'seo-title').length, 1);
});

test('a title of a sensible length passes', () => {
  const t = { ...tree([], 'dom'), doc: { title: '厨师图标 · Chef | iconbase' } };
  const report = lint(t, makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'seo-title').length, 0);
});

test('an SVG og:image is reported', () => {
  // Sharing platforms do not render SVG — the card comes out empty.
  // (x-cmd.com/iconbase's icon pages point theirs at the SVG.)
  const t = {
    ...tree([], 'dom'),
    doc: {
      title: '厨师图标 · Chef | iconbase',
      description: 'x'.repeat(80),
      og: { title: '厨师', description: 'x'.repeat(80), image: 'https://x-cmd.com/iconbase/i/people/chef.svg', url: 'https://x-cmd.com/iconbase/icon/people:chef' },
      twitter: { card: 'summary' },
      jsonLd: { ok: true, type: 'ImageObject' },
      h1: { count: 1, text: '厨师' },
    },
  };
  const report = lint(t, makeConfig(), 'x.html');
  const social = report.findings.filter((f) => f.rule === 'seo-social');
  assert.equal(social.length, 1);
  assert.match(social[0].message, /SVG/);
});

test('a page with two h1s is reported', () => {
  const t = {
    ...tree([], 'dom'),
    doc: { title: '厨师图标 · Chef | iconbase', h1: { count: 2, text: '厨师' } },
  };
  const report = lint(t, makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'seo-heading').length, 1);
});

test('JSON-LD that does not parse is reported', () => {
  const t = {
    ...tree([], 'dom'),
    doc: { title: '厨师图标 · Chef | iconbase', jsonLd: { ok: false, error: 'Unexpected token' } },
  };
  const report = lint(t, makeConfig(), 'x.html');
  assert.equal(report.findings.filter((f) => f.rule === 'seo-jsonld').length, 1);
});

test('a noindex page is not asked for SEO furniture', () => {
  const t = {
    ...tree([], 'dom'),
    doc: { title: '自研图标评分', robots: 'noindex, nofollow' },
  };
  const report = lint(t, makeConfig(), 'x.html');
  // 搜索引擎那套免了(它本来就不要进索引)……
  assert.equal(report.findings.filter((f) => f.rule.startsWith('seo-')).length, 0);
  assert.equal(report.findings.filter((f) => f.rule === 'page-canonical').length, 0);
  assert.equal(report.findings.filter((f) => f.rule === 'page-description').length, 0);
  // ……但 lang 还是要的:读屏软件照旧要念这一页
  assert.equal(report.findings.filter((f) => f.rule === 'page-lang').length, 1);
});

test('a missing title is reported once, not twice', () => {
  // The page family owns "what is missing"; the seo family owns "how good
  // it is". One root cause, one finding — the same sentence twice is noise.
  const t = { ...tree([], 'dom'), doc: {} };
  const report = lint(t, makeConfig(), 'x.html');
  const titles = report.findings.filter((f) => f.rule === 'page-title' || f.rule === 'seo-title');
  assert.equal(titles.length, 1);
  assert.equal(titles[0].rule, 'page-title');
});

test('a title that is present but too long is reported by the seo family', () => {
  const t = { ...tree([], 'dom'), doc: { title: 'x'.repeat(90) } };
  const report = lint(t, makeConfig(), 'x.html');
  const titles = report.findings.filter((f) => f.rule === 'page-title' || f.rule === 'seo-title');
  assert.equal(titles.length, 1);
  assert.equal(titles[0].rule, 'seo-title');
});
