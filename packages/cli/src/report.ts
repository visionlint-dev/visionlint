import type { LintReport, Level } from 'visionlint-core';

const LEVELS: Level[] = ['error', 'warn', 'info'];

const LEVEL_LABEL: Record<Level, string> = {
  error: 'error',
  warn: 'warn',
  info: 'info',
};

export function levelRank(level: Level): number {
  return LEVELS.indexOf(level);
}

export function formatReport(report: LintReport, file: string): string {
  const lines: string[] = [];
  lines.push(`=== visionlint ${file} ===`);
  lines.push(
    `通道 ${report.channel} · 画布 ${Math.round(report.canvas.width)}×${Math.round(report.canvas.height)} · ${report.findings.length} 处`,
  );
  lines.push('');

  for (const level of LEVELS) {
    const list = report.findings.filter((f) => f.level === level);
    if (!list.length) continue;
    lines.push(`[${LEVEL_LABEL[level]}] ${list.length} 处`);
    for (const f of list) {
      lines.push(`  ${f.rule}  ${f.message}`);
    }
    lines.push('');
  }

  if (report.skipped.length) {
    lines.push(`跳过 ${report.skipped.length} 条规则(此通道能力不足):`);
    for (const s of report.skipped) lines.push(`  ${s.rule} —— ${s.reason}`);
    lines.push('');
  }

  const counts = { error: 0, warn: 0, info: 0 };
  for (const f of report.findings) counts[f.level]++;
  const summary = `${counts.error} 处 error、${counts.warn} 处 warn、${counts.info} 处 info`;
  lines.push(counts.error ? `✗ ${summary}` : `✓ 没有 error(${summary})`);

  return lines.join('\n');
}
