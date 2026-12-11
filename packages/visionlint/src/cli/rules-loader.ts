import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateRule, type Rule } from '../index.js';

/**
 * Load rules from a directory.
 *
 * Every `.mjs` / `.js` file in the directory is imported. A module may export
 * a rule as its default export, an array of rules as its default export, or
 * an array as a named `rules` export.
 *
 * The rules have to be pure: no filesystem, no clock, no globals. That is
 * what lets them run in the terminal, in a worker and in a browser alike.
 */
export async function loadRules(dir: string): Promise<Rule[]> {
  const root = resolve(dir);
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`规则目录不存在:${root}`);
  }

  const files = readdirSync(root).filter((f) => /\.(mjs|js|cjs)$/.test(f)).sort();
  const rules: Rule[] = [];

  for (const file of files) {
    const full = join(root, file);
    if (!statSync(full).isFile()) continue;

    const mod = (await import(pathToFileURL(full).href)) as Record<string, unknown>;
    const candidates: unknown[] = [];

    const def = mod.default;
    if (Array.isArray(def)) candidates.push(...def);
    else if (def) candidates.push(def);

    const named = mod.rules;
    if (Array.isArray(named)) candidates.push(...named);
    else if (named) candidates.push(named);

    for (const c of candidates) rules.push(validateRule(c, file));
  }

  if (!rules.length) {
    console.error(`规则目录 ${root} 里没有找到规则`);
  }
  return rules;
}
