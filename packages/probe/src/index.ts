import type { LayoutTree } from 'visionlint-core';
import { probeUrl, type BrowserOptions, type ProbeConfig, type RawProbe } from './browser.js';
import { toTree } from './parse.js';

export { findChrome, probeUrl, type BrowserOptions, type ProbeConfig, type RawProbe } from './browser.js';
export { toTree } from './parse.js';

/** Collect a live page into the IR. */
export async function collectDom(url: string, options: BrowserOptions = {}, config: ProbeConfig = {}): Promise<LayoutTree> {
  const raw = await probeUrl(url, options, config);
  return toTree(raw);
}
