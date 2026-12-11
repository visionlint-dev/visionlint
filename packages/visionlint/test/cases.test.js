import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lint, makeConfig } from '../dist/index.js';
import { parseSvg } from '../dist/svg/index.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(HERE, '..', '..', '..', 'tests', 'fixtures');

/**
 * 用例目录 —— 每个目录一张设计稿 + 一份 expect.json(该报哪几条)。
 *
 * 规则改了、阈值改了,这里就是回归的第一道闸 ✓
 */
function cases() {
  if (!existsSync(FIXTURES)) return [];
  const out = [];
  for (const name of readdirSync(FIXTURES, { withFileTypes: true })) {
    if (!name.isDirectory()) continue;
    const dir = join(FIXTURES, name.name);
    const expectFile = join(dir, 'expect.json');
    if (!existsSync(expectFile)) continue;
    const expect = JSON.parse(readFileSync(expectFile, 'utf8'));
    // DOM 通道的用例要真浏览器,这里只跑 SVG 通道的
    if (expect.channel !== 'svg') continue;
    out.push({ name: name.name, dir, expect });
  }
  return out;
}

for (const c of cases()) {
  test(`用例 ${c.name}`, async () => {
    const bytes = readFileSync(join(c.dir, c.expect.input));
    const tree = await parseSvg(bytes);
    assert.equal(tree.channel, c.expect.channel, '通道不对');

    const cfg = makeConfig(c.expect.scope ? { scope: c.expect.scope } : {});
    const report = lint(tree, cfg, c.expect.input);
    const got = report.findings.map((f) => ({ rule: f.rule, level: f.level, message: f.message }));

    assert.deepEqual(
      got,
      c.expect.findings,
      `报的与期望的不一样\n  期望: ${JSON.stringify(c.expect.findings)}\n  实际: ${JSON.stringify(got)}`,
    );
  });
}
