import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * A minimal Chrome DevTools Protocol driver.
 *
 * Not a browser automation framework: it loads one page, runs one probe,
 * reads the answer. Everything else is overhead. Playwright would do this too,
 * but it would also bring its own Chromium — and the point here is that the
 * engine is a version-pinned Chromium we control.
 */

export interface ProbeConfig {
  /** selectors of elements that count as overlay panels */
  panelSelectors?: string[];
  /**
   * selectors of containers that are parked outside the viewport when closed.
   * Their subtree is skipped while they are off-screen — an off-canvas drawer
   * is design, not a layout bug.
   */
  offCanvasSelectors?: string[];
}

export interface BrowserOptions {
  /** explicit browser binary; otherwise we look around */
  chromePath?: string;
  headless?: boolean;
  viewport?: { width: number; height: number };
  /** how long to wait for the page to settle, ms */
  settleMs?: number;
  timeoutMs?: number;
  /** take a screenshot of the viewport while we are there */
  screenshot?: boolean;
}

export interface RawProbe {
  viewport: { width: number; height: number };
  /** base64 PNG of the viewport, when a screenshot was asked for */
  screenshot?: string;
  devicePixelRatio: number;
  bodyClass: string;
  /** the user agent of the browser that produced these numbers */
  userAgent?: string;
  /** the page's own background, when it has one */
  pageBackground?: { r: number; g: number; b: number; a: number };
  /** 页面级的东西:title / description / canonical / lang */
  doc?: {
    title?: string;
    description?: string;
    canonical?: string;
    lang?: string;
    robots?: string;
    viewport?: string;
    og?: Record<string, string | undefined>;
    twitter?: Record<string, string | undefined>;
    jsonLd?: { ok: boolean; type?: string; name?: string; context?: string; error?: string };
    h1?: { count: number; text?: string };
    hreflang?: Array<{ lang?: string; href?: string }>;
  };
  els: Array<Record<string, unknown>>;
}

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/snap/bin/chromium',
];

export function findChrome(explicit?: string): string {
  if (explicit) {
    if (!existsSync(explicit)) throw new Error(`找不到浏览器:${explicit}`);
    return explicit;
  }
  for (const c of CHROME_CANDIDATES) {
    if (c && existsSync(c)) return c;
  }
  throw new Error(
    '找不到 Chrome/Chromium。用 CHROME_PATH 指定,或装一个 Playwright 自带的 Chromium:\n' +
      '  npx playwright install chromium',
  );
}

/** The probe's source, read from wherever this package keeps it. */
export function readProbeSource(): string {
  const here = fileURLToPath(new URL('.', import.meta.url));
  for (const rel of ['../../src/probe/dom-extractor.js', './dom-extractor.js']) {
    const p = join(here, rel);
    if (existsSync(p)) return readFileSync(p, 'utf8');
  }
  throw new Error('找不到 dom-extractor.js');
}

export interface Cdp {
  send(method: string, params?: Record<string, unknown>): Promise<any>;
  evaluate(expression: string): Promise<any>;
  close(): void;
}

/** Open a browser session. The caller drives it and closes it when done. */
export async function connect(
  chromePath: string,
  opts: BrowserOptions,
): Promise<{ cdp: Cdp; proc: ChildProcess }> {
  const port = 9000 + Math.floor(Math.random() * 900);
  const profile = mkdtempSync(join(tmpdir(), 'vlint-chrome-'));
  const args = [
    '--disable-gpu',
    '--no-sandbox',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    `--user-data-dir=${profile}`,
    `--remote-debugging-port=${port}`,
  ];
  if (opts.headless !== false) args.unshift('--headless=new');
  args.push('about:blank');

  const proc = spawn(chromePath, args, { stdio: ['ignore', 'ignore', 'ignore'] });

  const deadline = Date.now() + (opts.timeoutMs ?? 30000);
  let list: any[] | null = null;
  while (Date.now() < deadline && !list) {
    await sleep(150);
    list = await fetch(`http://127.0.0.1:${port}/json/list`)
      .then((r) => r.json())
      .catch(() => null);
  }
  const target = list?.find((t: any) => t.type === 'page');
  if (!target) {
    proc.kill();
    rmSync(profile, { recursive: true, force: true });
    throw new Error('浏览器没起来');
  }

  const sock = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    sock.addEventListener('open', () => resolve());
    sock.addEventListener('error', () => reject(new Error('连不上浏览器')));
    setTimeout(() => reject(new Error('连浏览器超时')), 15000);
  });

  let id = 0;
  const pending = new Map<number, (v: any) => void>();
  sock.addEventListener('message', (ev: MessageEvent) => {
    const m = JSON.parse(String(ev.data));
    if (m.id && pending.has(m.id)) {
      pending.get(m.id)!(m);
      pending.delete(m.id);
    }
  });

  const send = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<any>((resolve) => {
      const i = ++id;
      pending.set(i, resolve);
      sock.send(JSON.stringify({ id: i, method, params }));
    });

  const cdp: Cdp = {
    send,
    async evaluate(expression: string) {
      const r = await send('Runtime.evaluate', {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (r?.result?.exceptionDetails) {
        throw new Error(r.result.exceptionDetails.exception?.description ?? '页面里跑出错了');
      }
      return r?.result?.result?.value;
    },
    close() {
      try {
        sock.close();
      } catch {
        /* already closed */
      }
    },
  };

  return { cdp, proc };
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * The probe's measurements, in pieces.
 *
 * A big page's result does not fit in one message: a list of 19,000 companies
 * comes to 9.6 MB of JSON, and asking the browser to hand that over in one
 * go hangs the connection. The result is parked on the page and read back in
 * slices — 200 KB each, which is fast.
 */
const PROBE_CHUNK = 200_000;

export async function collectProbe(cdp: Cdp, config: ProbeConfig = {}): Promise<RawProbe> {
  await cdp.evaluate(readProbeSource());
  const length = Number(
    await cdp.evaluate(`(() => {
      window.__vlintProbeJson = JSON.stringify(__vlintCollect(document, window, ${JSON.stringify(config)}));
      return window.__vlintProbeJson.length;
    })()`),
  );
  if (!length) throw new Error('探针没有返回结果');

  let json = '';
  for (let i = 0; i < length; i += PROBE_CHUNK) {
    json += await cdp.evaluate(`window.__vlintProbeJson.slice(${i}, ${i + PROBE_CHUNK})`);
  }
  return JSON.parse(json) as RawProbe;
}

/** Load a page, run the probe, return the raw measurements. */
export async function probeUrl(url: string, options: BrowserOptions = {}, config: ProbeConfig = {}): Promise<RawProbe> {
  const chromePath = findChrome(options.chromePath);
  const viewport = options.viewport ?? { width: 1280, height: 900 };
  const { cdp, proc } = await connect(chromePath, options);

  try {
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: viewport.width < 700,
    });
    await cdp.send('Page.navigate', { url });

    // Wait until the page has actually rendered. A SPA that has not hydrated
    // yet would be measured as an empty document, which is worse than an error.
    const settle = options.settleMs ?? 1500;
    const deadline = Date.now() + (options.timeoutMs ?? 30000);
    let ready = false;
    while (Date.now() < deadline && !ready) {
      await sleep(200);
      const state = await cdp.evaluate(
        `(() => { try { return { ready: document.readyState, nodes: document.querySelectorAll('body *').length }; } catch (e) { return null; } })()`,
      );
      ready = !!state && state.ready === 'complete' && state.nodes > 0;
    }
    await sleep(settle);

    const data = await collectProbe(cdp, config);

    if (options.screenshot) {
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      if (shot?.result?.data) (data as RawProbe).screenshot = shot.result.data;
    }

    return data as RawProbe;
  } finally {
    cdp.close();
    proc.kill();
  }
}
