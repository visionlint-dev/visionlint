import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LayoutTree } from 'visionlint-core';
import { collectDom, type BrowserOptions, type ProbeConfig } from 'visionlint-probe';
import { parseSvg } from 'visionlint-svg';

export type Channel = 'svg' | 'dom';

export interface CollectOptions {
  browser?: BrowserOptions;
  probe?: ProbeConfig;
}

/**
 * Work out which channel an input belongs to, and collect it.
 *
 * The user should not have to know: a .svg goes through the vector parser, a
 * page goes through a real browser. One command, one report.
 */
export async function collect(input: string, options: CollectOptions = {}): Promise<{ tree: LayoutTree; channel: Channel }> {
  if (/^https?:\/\//i.test(input)) {
    const tree = await collectDom(input, options.browser, options.probe);
    return { tree, channel: 'dom' };
  }

  if (/\.html?$/i.test(input)) {
    const file = pathToFileURL(resolve(input)).href;
    const tree = await collectDom(file, options.browser, options.probe);
    return { tree, channel: 'dom' };
  }

  if (/\.svg$/i.test(input)) {
    const bytes = readFileSync(resolve(input));
    const tree = await parseSvg(bytes);
    return { tree, channel: 'svg' };
  }

  throw new Error(
    `看不出这是什么类型的输入:${input}\n` +
      '支持 .svg、.html,或者一个 http(s) 网址。',
  );
}
