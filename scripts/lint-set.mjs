// 一批图标过一遍 logo 那族规则 —— 谁不行、哪一条不行,排个序。
// 用法:node scripts/lint-set.mjs <图标目录> [--json]
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseSvg } from '../packages/visionlint/dist/svg/index.js';
import { lint } from '../packages/visionlint/dist/engine.js';
import { makeConfig } from '../packages/visionlint/dist/config.js';

const root = process.argv[2];
const json = process.argv.includes('--json');
const selfOnly = process.argv.includes('--self');
if (!root) { console.error('用法: lint-set.mjs <目录> [--self] [--json]'); process.exit(1); }

// --self:只量自绘那批 —— 第三方的东西原样搬来,条款不许改,量了也改不得
let only = null;
if (selfOnly) {
  const cats = JSON.parse(readFileSync(join(root, '..', 'cats.json'), 'utf8'));
  only = new Set(Object.entries(cats).filter(([, v]) => String(v.source || '').includes('自绘')).map(([k]) => k));
}

const files = [];
(function walk(dir, top) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      // 分类是顶层那一层;版本目录(v0 等)在它下面 —— 只按顶层筛自绘
      if (top && only && !only.has(e.name)) continue;
      walk(p, false);
    } else if (e.name.endsWith('.svg')) files.push(p);
  }
})(root, true);
files.sort();

const cfg = makeConfig({ scope: 'logo' });
const rows = [];
for (const f of files) {
  let tree;
  try { tree = await parseSvg(readFileSync(f)); } catch (e) { rows.push({ file: relative(root, f), error: String(e.message) }); continue; }
  const r = lint(tree, cfg, f);
  const findings = r.findings.map((x) => ({ rule: x.rule, level: x.level, message: x.message, detail: x.detail }));
  if (findings.length) rows.push({ file: relative(root, f), findings });
}

const byRule = {};
for (const r of rows) for (const f of r.findings || []) (byRule[f.rule] ||= []).push(r.file);
const summary = Object.fromEntries(Object.entries(byRule).map(([k, v]) => [k, v.length]));

if (json) { console.log(JSON.stringify({ total: files.length, flagged: rows.length, summary, rows }, null, 2)); process.exit(0); }

console.log(`过了一遍 ${files.length} 枚图标,${rows.length} 枚有问题`);
console.log('按规则:', JSON.stringify(summary));
for (const r of rows) {
  console.log('\n' + r.file);
  for (const f of r.findings || []) console.log(`  [${f.level}] ${f.rule}  ${f.message}`);
  if (r.error) console.log('  [error] 解析失败 ' + r.error);
}
