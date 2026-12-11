import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LayoutTree } from '../ir.js';
import { probeUrl, toTree, type BrowserOptions, type ProbeConfig } from '../probe/index.js';
import { parseSvg } from '../svg/index.js';

export type Channel = 'svg' | 'dom';

export interface CollectOptions {
  browser?: BrowserOptions;
  probe?: ProbeConfig;
  /** a font to measure text with, for scripts the bundled face does not cover */
  font?: Uint8Array;
}

/** Which engine produced the numbers, so a disagreement can be explained. */
export interface Engine {
  browser?: string;
}

/** A PNG of the measured viewport, base64. Only the DOM channel has one. */
export interface CollectResult {
  tree: LayoutTree;
  channel: Channel;
  engine: Engine;
  screenshot?: string;
}

/**
 * Work out which channel an input belongs to, and collect it.
 *
 * The user should not have to know: a .svg goes through the vector parser, a
 * page goes through a real browser. One command, one report.
 */
export async function collect(
  input: string,
  options: CollectOptions = {},
): Promise<CollectResult> {
  if (/^https?:\/\//i.test(input)) {
    const raw = await probeUrl(input, options.browser, options.probe);
    return {
      tree: toTree(raw),
      channel: 'dom',
      engine: { browser: chromeVersion(raw.userAgent) },
      ...(raw.screenshot ? { screenshot: raw.screenshot } : {}),
    };
  }

  if (/\.html?$/i.test(input)) {
    const file = pathToFileURL(resolve(input)).href;
    const raw = await probeUrl(file, options.browser, options.probe);
    return {
      tree: toTree(raw),
      channel: 'dom',
      engine: { browser: chromeVersion(raw.userAgent) },
      ...(raw.screenshot ? { screenshot: raw.screenshot } : {}),
    };
  }

  if (/\.svg$/i.test(input)) {
    const bytes = readFileSync(resolve(input));
    const tree = await parseSvg(bytes, undefined, options.font);
    return { tree, channel: 'svg', engine: {} };
  }

  throw new Error(
    `看不出这是什么类型的输入:${input}\n` +
      '支持 .svg、.html,或者一个 http(s) 网址。',
  );
}

/** Pull the browser name and version out of a user agent string. */
export function chromeVersion(ua: string | undefined): string | undefined {
  if (!ua) return undefined;
  const m = /Chrome\/([\d.]+)/.exec(ua);
  if (m) return `Chrome ${m[1]}`;
  const s = /Version\/([\d.]+).*Safari/.exec(ua);
  if (s) return `Safari ${s[1]}`;
  return ua.split(') ').pop()?.split(' ')[0];
}
