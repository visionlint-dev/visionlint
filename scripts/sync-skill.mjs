// 把 skill 从一处同步到三处。
//
//   packages/visionlint/skill/SKILL.md   ← 唯一的源(npm 包带着它)
//   SKILL.md                             ← 仓根,agent 找得到
//   .claude/skills/visionlint/SKILL.md    ← clone 下来就是现成的 skill
//
// 三处内容必须一样,所以只在这里改。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'packages', 'visionlint', 'skill', 'SKILL.md');

const body = readFileSync(SRC, 'utf8');

const targets = [join(ROOT, 'SKILL.md'), join(ROOT, '.claude', 'skills', 'visionlint', 'SKILL.md')];

for (const t of targets) {
  mkdirSync(dirname(t), { recursive: true });
  const current = existsSync(t) ? readFileSync(t, 'utf8') : null;
  if (current !== body) {
    writeFileSync(t, body);
    console.log(`同步 ${t}`);
  }
}

console.log('skill 已同步');
