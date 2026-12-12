import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPicture } from '../dist/cli/picture.js';
import { renderMarkdown } from '../dist/cli/report.js';
import { IR_VERSION } from '../dist/index.js';

function tree(nodes) {
  return {
    version: IR_VERSION,
    channel: 'dom',
    canvas: { width: 1280, height: 900 },
    background: { r: 19, g: 18, b: 24, a: 1 },
    capabilities: {
      textMetrics: true,
      computedStyle: true,
      semantics: true,
      scrollers: true,
      transform: true,
      occlusion: true,
    },
    nodes,
  };
}

function node(index, over = {}) {
  return {
    index,
    id: over.id ?? `n${index}`,
    kind: over.kind ?? 'unknown',
    rect: over.rect ?? { x: 10, y: 20, width: 30, height: 12 },
    parent: over.parent ?? null,
    children: over.children ?? [],
    z: index,
    ...over,
  };
}

test('a blank picture is not a picture', () => {
  // 整张图一个颜色 —— 裁到了空白处
  const blank = checkPicture({ distinct: 1, red: 0, ink: 0, width: 400, height: 120 });
  assert.equal(blank.ok, false);
  assert.match(blank.why, /空白/);
});

test('a picture without the annotation is not evidence', () => {
  const noRed = checkPicture({ distinct: 40, red: 0, ink: 0.2, width: 400, height: 120 }, { needsRed: true });
  assert.equal(noRed.ok, false);
  assert.match(noRed.why, /红框/);
});

test('a picture with content and the annotation passes', () => {
  const good = checkPicture({ distinct: 40, red: 600, ink: 0.2, width: 400, height: 120 }, { needsRed: true });
  assert.equal(good.ok, true);
});

test('a picture too small to read is rejected', () => {
  const tiny = checkPicture({ distinct: 40, red: 600, ink: 0.2, width: 20, height: 8 }, { needsRed: true });
  assert.equal(tiny.ok, false);
});

test('the report says where the elements are', () => {
  const t = tree([
    node(0, { sel: 'span.count', text: '23', rect: { x: 200, y: 273, width: 15, height: 19 } }),
    node(1, { sel: 'span.head', text: '分类', rect: { x: 18, y: 68, width: 207, height: 32 } }),
  ]);
  const finding = {
    rule: 'contrast',
    level: 'error',
    message: '2 处文字对比度只有 3.81:1(要 4.5:1)',
    nodes: [0, 1],
    detail: { ratio: 3.81, required: 4.5, count: 2 },
  };
  const md = renderMarkdown(
    'https://x-cmd.com/iconbase/',
    { findings: [finding], skipped: [], channel: 'dom' },
    t,
    [{ location: '01-contrast.png' }],
    { input: 'https://x-cmd.com/iconbase/', outDir: '/tmp', cfg: {} },
    { viewport: { width: 1280, height: 900 }, page: { width: 1280, height: 2500 } },
  );

  // 每个元素都要能找得到 —— 选择器、文字、坐标
  assert.match(md, /`span\.count`/);
  assert.match(md, /`span\.head`/);
  assert.match(md, /\| 200 \| 273 \| 15 \| 19 \|/);
  assert.match(md, /\| 18 \| 68 \| 207 \| 32 \|/);
  // 处置:只提问题 + 已知例外的指引
  assert.match(md, /只提问题,不给改法/);
  assert.match(md, /known-exceptions\.json/);
  assert.match(md, /"rules": \["contrast"\]/);
  // 图
  assert.match(md, /!\[[^\]]*\]\(\.\/01-contrast\.png\)/);
});

test('the report says so when a picture could not be made', () => {
  const t = tree([node(0, { sel: 'a', text: '图库' })]);
  const finding = {
    rule: 'tap',
    level: 'warn',
    message: '可点区域只有 26×21',
    nodes: [0],
    detail: { width: 26, height: 21 },
  };
  const md = renderMarkdown(
    'https://x-cmd.com/iconbase/',
    { findings: [finding], skipped: [], channel: 'dom' },
    t,
    [{ problem: '整张图一个颜色 —— 裁到了空白处' }],
    { input: 'https://x-cmd.com/iconbase/', outDir: '/tmp', cfg: {} },
    {},
  );
  assert.match(md, /示意图没画出来/);
  assert.match(md, /裁到了空白处/);
});
