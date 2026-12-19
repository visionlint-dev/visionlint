import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findAlikePairs, ALIKE_THRESHOLD } from '../dist/likeness.js';

/**
 * 「两枚像不像」的回归测试。
 *
 * 这里的每一对都是真踩过的坑 —— 指标定下来之前,这些是要么误报、要么漏报的:
 * 白卡片上淡淡的圆盘跟淡淡的方块(颜色几乎一样,一眼能分),
 * 线稿那套(bootstrap、simple icons)整片误报。
 */

const svg = (body, size = 24) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}">${body}</svg>`;

const bytes = (s) => new TextEncoder().encode(s);

/** 几乎一样的两枚 —— 同一张图,挪了半格 */
const twinA = svg('<rect x="4" y="4" width="16" height="16" rx="3" fill="#3b82f6"/>');
const twinB = svg('<rect x="4.4" y="4.2" width="16" height="16" rx="3" fill="#3b82f6"/>');

/** 明显不同的两枚 —— 圆与三角 */
const dotA = svg('<circle cx="12" cy="12" r="8" fill="#ef4444"/>');
const dotB = svg('<path d="M12 4 20 20H4z" fill="#ef4444"/>');

/** 白卡片打底:里面是淡淡的圆盘 vs 是几个色块 —— 颜色几乎一样,一眼能分 */
const cardDisc = svg(
  '<rect x="2.7" y="3.9" width="18.6" height="16.2" rx="2.4" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1.2"/>' +
    '<circle cx="12" cy="12" r="6.8" fill="#f0f9ff" stroke="#bae6fd" stroke-width="1.3"/>' +
    '<circle cx="12" cy="12" r="1.4" fill="#1e293b"/>',
);
const cardChips = svg(
  '<rect x="2.7" y="3.9" width="18.6" height="16.2" rx="2.4" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1.2"/>' +
    '<rect x="4.4" y="5.6" width="4.6" height="13" rx="1" fill="#f1f5f9"/>' +
    '<rect x="5.2" y="7.6" width="3" height="3" rx="0.6" fill="#4f46e5"/>' +
    '<rect x="10.5" y="10.8" width="3" height="3.4" rx="0.6" fill="#a5b4fc"/>',
);

/** 线稿那套:两枚不同的线稿图标 */
const lineA = svg(
  '<path d="M3 8h10a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3H9l-4 3v-3a3 3 0 0 1-2-3z" fill="none" stroke="#111827" stroke-width="1.6"/>',
);
const lineB = svg(
  '<circle cx="12" cy="12" r="7.5" fill="none" stroke="#111827" stroke-width="1.6"/><path d="M12 7v5l3 2" fill="none" stroke="#111827" stroke-width="1.6"/>',
);

/** 同一个形状,两个颜色 —— 形状一样但颜色分得出,不算撞 */
const blueBall = svg('<circle cx="12" cy="12" r="8" fill="#3b82f6"/>');
const redBall = svg('<circle cx="12" cy="12" r="8" fill="#ef4444"/>');

const icon = (name, group, s) => ({ name, group, bytes: bytes(s) });

test('两枚几乎一样的图标会被挑出来', async () => {
  const pairs = await findAlikePairs([
    icon('a.svg', 'g', twinA),
    icon('b.svg', 'g', twinB),
  ]);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].a, 'a.svg');
  assert.equal(pairs[0].b, 'b.svg');
  assert.ok(pairs[0].alike >= ALIKE_THRESHOLD);
});

test('明显不同的两枚不会被挑出来', async () => {
  const pairs = await findAlikePairs([
    icon('a.svg', 'g', dotA),
    icon('b.svg', 'g', dotB),
  ]);
  assert.equal(pairs.length, 0);
});

test('白卡片上淡淡的圆盘与几个色块 —— 颜色几乎一样,但一眼能分', async () => {
  const pairs = await findAlikePairs([
    icon('a.svg', 'g', cardDisc),
    icon('b.svg', 'g', cardChips),
  ]);
  assert.equal(pairs.length, 0, `不该算像:${JSON.stringify(pairs)}`);
});

test('两枚不同的线稿不会被整片误报', async () => {
  const pairs = await findAlikePairs([
    icon('a.svg', 'g', lineA),
    icon('b.svg', 'g', lineB),
  ]);
  assert.equal(pairs.length, 0, `不该算像:${JSON.stringify(pairs)}`);
});

test('同一个形状两个颜色 —— 分得出,不算撞', async () => {
  const pairs = await findAlikePairs([
    icon('a.svg', 'g', blueBall),
    icon('b.svg', 'g', redBall),
  ]);
  assert.equal(pairs.length, 0, `不该算像:${JSON.stringify(pairs)}`);
});

test('只比同一组里的两枚 —— 跨分类不构成撞车', async () => {
  const pairs = await findAlikePairs([
    icon('a.svg', 'one', twinA),
    icon('b.svg', 'two', twinB),
  ]);
  assert.equal(pairs.length, 0);
});

test('门槛以上才报 —— 门槛抬高就少报', async () => {
  const icons = [
    icon('a.svg', 'g', twinA),
    icon('b.svg', 'g', twinB),
    icon('c.svg', 'g', dotA),
  ];
  assert.equal((await findAlikePairs(icons, { threshold: 0.9 })).length, 1);
  assert.equal((await findAlikePairs(icons, { threshold: 0.999 })).length, 0);
});

test('按尺寸判 —— 24px 与 48px 的判定可以不同', async () => {
  const icons = [
    icon('a.svg', 'g', twinA),
    icon('b.svg', 'g', twinB),
  ];
  const at24 = await findAlikePairs(icons, { size: 24 });
  const at48 = await findAlikePairs(icons, { size: 48 });
  assert.equal(at24.length, 1);
  assert.equal(at48.length, 1);
});
