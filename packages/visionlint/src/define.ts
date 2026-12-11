import type { Rule } from './ir.js';

const LEVELS = new Set(['error', 'warn', 'info']);

/**
 * Define a rule.
 *
 * Rules are the part of VisionLint that is meant to grow — by us, by you, by
 * anyone. This is the whole contract:
 *
 *   id       a stable name. It is what exemptions match on, so do not rename
 *            a rule once people have started exempting it.
 *   level    error = the information cannot be read, warn = it looks off,
 *            info = style advice.
 *   needs    the channel capabilities the rule relies on. If the channel
 *            cannot provide them the rule is skipped with a reason, never
 *            silently passed.
 *   channels which inputs the rule applies to. Omit for all of them.
 *   run      a pure function: (tree, config) => findings.
 *
 * **The rule must be pure.** No filesystem, no npm, no clock, no globals, no
 * browser APIs. That is what lets the same rule run in the terminal, in a
 * worker and in a browser, and what lets it move into an embedded engine
 * unchanged later.
 */
export function defineRule(spec: Rule): Rule {
  if (!spec || typeof spec.id !== 'string' || !spec.id) {
    throw new Error('规则必须有 id');
  }
  if (!LEVELS.has(spec.level)) {
    throw new Error(`规则 ${spec.id} 的 level 不对:${spec.level}(要 error / warn / info)`);
  }
  if (typeof spec.run !== 'function') {
    throw new Error(`规则 ${spec.id} 缺少 run 函数`);
  }
  if (!Array.isArray(spec.needs)) {
    throw new Error(`规则 ${spec.id} 的 needs 必须是数组`);
  }
  return {
    id: spec.id,
    level: spec.level,
    needs: [...spec.needs],
    ...(spec.channels ? { channels: [...spec.channels] } : {}),
    run: spec.run,
  };
}

/** Check that a loaded rule is usable, and say what is wrong if it is not. */
export function validateRule(rule: unknown, source = ''): Rule {
  const where = source ? `(${source})` : '';
  if (!rule || typeof rule !== 'object') {
    throw new Error(`规则必须是对象${where}`);
  }
  try {
    return defineRule(rule as Rule);
  } catch (err) {
    throw new Error(`${(err as Error).message}${where}`);
  }
}
