import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import {
  applyIgnores,
  lint,
  makeConfig,
  mergeIntoDesign,
  renderOverlay,
  renderOverlayBody,
  PRESETS,
  RULES,
  findPreset,
  type ConfigOverrides,
  type IgnoreConfig,
  type Level,
  type LintReport,
} from '../index.js';
import { collect } from './channels.js';
import { parseSvg } from '../svg/index.js';
import { ALIKE_THRESHOLD, findAlikePairs } from '../likeness.js';
import { formatReport, levelRank } from './format.js';
import { loadRules } from './rules-loader.js';
import { applyExcludes, EXCLUDE_PATH, type ExcludeConfig } from '../excludes.js';
import { buildReport } from './report.js';
import { bundledFont } from './fonts.js';

/** 目录下的 svg(递归)—— 量一批图标用 */
function svgUnder(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.toLowerCase().endsWith('.svg')) out.push(p);
    }
  };
  walk(dir);
  return out.sort();
}

const USAGE = `vlint —— 给设计 Agent 用的版面检查与 SVG 辅助线

用法:
  vlint check <输入>      检查一个设计稿(.svg / .html / 网址)
  vlint overlay <输入>    只出辅助线 SVG
  vlint alike <目录>      找一批图标里分不出来的两枚(同一子目录为一组)
  vlint rules             列出规则
  vlint report <输入>     生成 issue 报告(markdown + 每条一张示意图)
  vlint skill             打印 skill(装进你自己的 agent 用)

选项:
  --json                  输出机器可读的 JSON
  --out <路径>            结果写文件而不是 stdout
  --fail-on <级别>        none|info|warn|error,默认 error
  --threshold <数>        alike 的门槛,默认 0.9
  --scope <族>           layout|logo,默认 layout(图标用 logo)
  --at <像素>            logo 族按多大的尺寸判(默认 24;架构图里用 48)
  --only <规则,规则>      只跑这几条
  --skip <规则,规则>      跳过这几条
  --grid <像素>           网格基准,默认 8
  --tolerance <像素>      对齐容差,默认 1
  --config <路径>         阈值配置(JSON)
  --ignore <路径>         豁免配置(JSON)
  --width <像素>          浏览器视口宽(HTML 通道)
  --height <像素>         浏览器视口高
  --chrome <路径>         指定浏览器
  --rules <目录>          从目录加载外部规则(.mjs / .js)
  --font <路径>           用指定的字体度量文字(默认用内置的:拉丁 + 3755 常用汉字)
  --screenshot <路径>     顺便截一张视口的图(网页通道)
  --exclude <路径>        已知例外的 json(默认找 .x-cmd/visionlint/known-exceptions.json)
  --report <目录>         生成 issue 报告(markdown + 每条一张示意图)
  --preset <名字>         辅助线预设:golden-spiral / icon-grid
  --panel <选择器,选择器>  视作浮层面板的选择器
  --off-canvas <选择器,选择器>  关闭时停在视口外的容器(侧抽屉之类)
  --for-ai                把辅助线并进设计稿(给视觉模型看)
  --show-grid             画出网格线
  --help

例子:
  vlint check ./design.svg
  vlint alike ./icons --at 24
  vlint check https://example.com --json
  vlint overlay ./design.svg --out overlay.svg
`;

interface Args {
  command: string;
  input?: string;
  values: Record<string, string | boolean | string[]>;
}

function parse(argv: string[]): Args {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: { type: 'boolean', default: false },
      out: { type: 'string' },
      'fail-on': { type: 'string', default: 'error' },
      scope: { type: 'string' },
      at: { type: 'string' },
      only: { type: 'string' },
      skip: { type: 'string' },
      grid: { type: 'string' },
      tolerance: { type: 'string' },
      config: { type: 'string' },
      ignore: { type: 'string' },
      width: { type: 'string' },
      height: { type: 'string' },
      chrome: { type: 'string' },
      panel: { type: 'string' },
      'off-canvas': { type: 'string' },
      rules: { type: 'string' },
      preset: { type: 'string' },
      font: { type: 'string' },
      screenshot: { type: 'string' },
      exclude: { type: 'string' },
      report: { type: 'string' },
      'for-ai': { type: 'boolean', default: false },
      'show-grid': { type: 'boolean', default: false },
      threshold: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
  });

  return {
    command: positionals[0] ?? '',
    input: positionals[1],
    values: values as Args['values'],
  };
}

function splitList(value: unknown): string[] | undefined {
  if (typeof value !== 'string' || !value) return undefined;
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

interface ProjectConfig {
  /** threshold overrides */
  thresholds?: ConfigOverrides;
  /** exemptions */
  ignore?: IgnoreConfig['ignore'];
  /** probe configuration: panels and off-canvas containers */
  probe?: { panelSelectors?: string[]; offCanvasSelectors?: string[] };
}

function readJson<T>(path: string | undefined): T | undefined {
  if (!path) return undefined;
  const file = resolve(path);
  if (!existsSync(file)) throw new Error(`配置文件不存在:${file}`);
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

export async function main(argv: string[]): Promise<void> {
  const args = parse(argv);

  if (args.values.help || (!args.command && !argv.length)) {
    console.log(USAGE);
    return;
  }

  const extraRules = args.values.rules ? await loadRules(args.values.rules as string) : [];

  if (args.command === 'skill') {
    // 把 skill 打印出来,让人装进自己的 agent
    const skill = readFileSync(
      fileURLToPath(new URL('../../skill/SKILL.md', import.meta.url)),
      'utf8',
    );
    const out = args.values.out as string | undefined;
    if (out) {
      writeFileSync(resolve(out), skill);
      console.error(`skill 写到 ${resolve(out)}`);
    } else {
      process.stdout.write(skill);
    }
    return;
  }

  if (args.command === 'rules') {
    for (const rule of [...RULES, ...extraRules]) {
      const scope = rule.channels ? rule.channels.join('/') : 'all';
      console.log(`${rule.id.padEnd(16)} ${rule.level.padEnd(6)} ${scope.padEnd(8)} ${rule.needs.join(', ') || '-'}`);
    }
    return;
  }

  if (args.command === 'alike') {
    if (!args.input) {
      console.error('缺输入。给一个装满图标的目录。\n');
      console.error(USAGE);
      process.exit(3);
    }
    const root = resolve(args.input);
    if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
      console.error(`不是一个目录:${root}`);
      process.exit(3);
    }
    const size = args.values.at !== undefined ? Number(args.values.at) : 24;
    const threshold = args.values.threshold !== undefined ? Number(args.values.threshold) : ALIKE_THRESHOLD;

    // 组 = 图标所在的子目录(同一分类)—— 只在组内比
    const icons = svgUnder(root).map((f) => ({
      name: relative(root, f),
      group: relative(root, dirname(f)) || '.',
      bytes: new Uint8Array(readFileSync(f)),
    }));

    const pairs = await findAlikePairs(icons, { size, threshold });
    const groups = new Set(icons.map((i) => i.group)).size;

    if (args.values.json) {
      console.log(
        JSON.stringify({ size, threshold, icons: icons.length, groups, pairs }, null, 2),
      );
    } else {
      console.log(
        `两枚像不像 —— ${icons.length} 枚图标,${groups} 组,${size}px,门槛 ${threshold}`,
      );
      if (!pairs.length) {
        console.log('  没有分不出来的两枚 ✓');
      }
      for (const p of pairs) {
        console.log(
          `  ${p.alike.toFixed(3)}  ${p.group.padEnd(14)} ${p.a.padEnd(22)} ↔ ${p.b.padEnd(22)} 颜色 ${p.colour.toFixed(3)} 结构 ${p.structure.toFixed(3)}`,
        );
      }
    }

    // 跟别的一样:按 --fail-on 决定要不要以失败退出(CI 里当闸用)
    // 「像」这一族是 warn 级的 —— 要当闸使,得显式说 --fail-on warn
    const failOn = (args.values['fail-on'] as string) ?? 'error';
    if (pairs.length && (failOn === 'warn' || failOn === 'info')) {
      process.exit(1);
    }
    return;
  }

  if (args.command !== 'check' && args.command !== 'overlay' && args.command !== 'report') {
    console.error(`不知道的命令:${args.command}\n`);
    console.error(USAGE);
    process.exit(3);
  }

  if (!args.input) {
    console.error('缺输入。给一个 .svg、.html 或者网址。\n');
    console.error(USAGE);
    process.exit(3);
  }

  const overrides: ConfigOverrides = {};
  let ignores: IgnoreConfig['ignore'] = [];
  let probe: { panelSelectors?: string[]; offCanvasSelectors?: string[] } = {};

  const configFile = readJson<ProjectConfig>(args.values.config as string | undefined);
  if (configFile) {
    Object.assign(overrides, configFile.thresholds ?? {});
    if (configFile.ignore) ignores = [...ignores, ...configFile.ignore];
    if (configFile.probe) probe = { ...probe, ...configFile.probe };
  }

  const ignoreFile = readJson<IgnoreConfig>(args.values.ignore as string | undefined);
  if (ignoreFile?.ignore) ignores = [...ignores, ...ignoreFile.ignore];

  // 已知例外:参数优先,否则找项目里的 .x-cmd/visionlint/known-exceptions.json
  let excludeConfig: ExcludeConfig | undefined;
  const excludeArg = args.values.exclude as string | undefined;
  if (excludeArg) {
    excludeConfig = readJson<ExcludeConfig>(excludeArg);
  } else {
    const inProject = resolve(process.cwd(), EXCLUDE_PATH);
    if (existsSync(inProject)) {
      excludeConfig = readJson<ExcludeConfig>(inProject);
      console.error(`用项目里的已知例外:${inProject}`);
    }
  }
  if (args.values.scope !== undefined) overrides.scope = args.values.scope as 'layout' | 'logo';
  if (args.values.at !== undefined) overrides.logoAtSize = Number(args.values.at);
  if (args.values.grid !== undefined) overrides.gridUnit = Number(args.values.grid);
  if (args.values.tolerance !== undefined) overrides.alignTolerance = Number(args.values.tolerance);
  const cfg = makeConfig(overrides);

  const viewport =
    args.values.width !== undefined || args.values.height !== undefined
      ? { width: Number(args.values.width ?? 1280), height: Number(args.values.height ?? 900) }
      : undefined;

  const panels = splitList(args.values.panel);
  const offCanvas = splitList(args.values['off-canvas']);
  if (panels) probe.panelSelectors = panels;
  if (offCanvas) probe.offCanvasSelectors = offCanvas;

  // A font of your own wins; otherwise the bundled one, which covers Latin
  // and the 3755 common Chinese characters.
  const fontPath = args.values.font as string | undefined;
  const font = fontPath ? new Uint8Array(readFileSync(resolve(fontPath))) : bundledFont();

  // 目录:量一批图标 —— 一枚一枚量,汇总出来
  const failOnEarly = (args.values['fail-on'] as string) ?? 'error';
  const thresholdEarly = failOnEarly === 'none' ? -1 : levelRank(failOnEarly as Level);
  // A directory of designs to measure one by one. A URL is not a path, so it
  // never reaches statSync.
  const isPath = !/^https?:\/\//i.test(args.input) && !/\.html?$/i.test(args.input);
  if (isPath && statSync(args.input, { throwIfNoEntry: false })?.isDirectory()) {
    const files = svgUnder(args.input);
    const reports = [];
    for (const f of files) {
      const bytes = readFileSync(f);
      const t = await parseSvg(bytes, undefined, font);
      const r = lint(t, cfg, f, {
        only: splitList(args.values.only),
        skip: splitList(args.values.skip),
        extraRules,
      });
      if (ignores.length) r.findings = applyIgnores(r.findings, { ignore: ignores }, f, t);
      reports.push(r);
    }
    const flagged = reports.filter((r) => r.findings.length);
    if (args.values.json) {
      const out = {
        version: reports[0]?.version ?? 1,
        channel: 'svg' as const,
        file: args.input,
        canvas: { width: 0, height: 0 },
        findings: [],
        skipped: [],
        total: reports.length,
        flagged: flagged.length,
        reports,
      };
      process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
    } else {
      console.log(`量了 ${reports.length} 个文件,${flagged.length} 个有问题`);
      for (const r of flagged) {
        console.log(`\n${r.file}`);
        for (const f of r.findings) console.log(`  [${f.level}] ${f.rule}  ${f.message}`);
      }
    }
    const worst = reports.flatMap((r) => r.findings).reduce((m, f) => Math.max(m, levelRank(f.level)), -1);
    // 用 exitCode 而不是 exit —— process.exit 会把管道里没写完的截断 ✗(JSON 会缺尾巴)
    if (worst >= thresholdEarly) process.exitCode = 1;
    return;
  }


  
  const shotPath = args.values.screenshot as string | undefined;
  const { tree, engine, screenshot } = await collect(args.input, {
    browser: {
      ...(viewport ? { viewport } : {}),
      ...(args.values.chrome ? { chromePath: args.values.chrome as string } : {}),
      ...(shotPath ? { screenshot: true } : {}),
    },
    probe,
    ...(font ? { font } : {}),
  });

  const report = lint(tree, cfg, args.input, {
    only: splitList(args.values.only),
    skip: splitList(args.values.skip),
    extraRules,
  });
  if (engine.browser) report.engine = { browser: engine.browser };
  if (shotPath && screenshot) {
    writeFileSync(resolve(shotPath), Buffer.from(screenshot, 'base64'));
    console.error(`截图写到 ${resolve(shotPath)}`);
  }

  if (args.command === 'report') {
    const outDir = (args.values.report as string | undefined) ?? 'vlint-report';
    const extraRules = args.values.rules ? await loadRules(args.values.rules as string) : [];
    const result = await buildReport({
      input: args.input!,
      outDir: resolve(outDir),
      cfg,
      browser: {
        ...(viewport ? { viewport } : {}),
        ...(args.values.chrome ? { chromePath: args.values.chrome as string } : {}),
      },
      probe,
      extraRules,
      only: splitList(args.values.only),
      skip: splitList(args.values.skip),
      exclude: excludeConfig,
    });
    console.error(
      `报告写到 ${resolve(outDir)}(${result.findings.length} 处,${result.pictures.length} 张示意图)`,
    );
    for (const f of result.findings) console.error(`  [${f.level}] ${f.rule}  ${f.message}`);
    return;
  }


  if (ignores.length) {
    report.findings = applyIgnores(report.findings, { ignore: ignores }, args.input, tree);
  }
  if (excludeConfig) {
    const { kept, excluded } = applyExcludes(report.findings, excludeConfig, args.input, tree);
    report.findings = kept;
    for (const e of excluded) {
      console.error(`已排除(已知例外):${e.finding.rule} —— ${e.finding.message}${e.note ? ` —— ${e.note}` : ''}`);
    }
  }

  if (args.command === 'overlay') {
    const preset = args.values.preset ? findPreset(args.values.preset as string) : undefined;
    if (args.values.preset && !preset) {
      throw new Error(`没有这个预设:${args.values.preset}(有 ${PRESETS.map((p) => p.id).join(' / ')})`);
    }
    const options = {
      showGrid: !!args.values['show-grid'],
      gridUnit: cfg.gridUnit,
      guides: preset ? preset.guides(tree) : undefined,
    };
    let svg: string;
    if (args.values['for-ai'] && /\.svg$/i.test(args.input)) {
      const original = readFileSync(resolve(args.input), 'utf8');
      svg = mergeIntoDesign(original, renderOverlayBody(tree, report.findings, options));
    } else {
      svg = renderOverlay(tree, report.findings, options);
    }
    const out = args.values.out as string | undefined;
    if (out) {
      writeFileSync(resolve(out), svg);
      console.error(`辅助线写到 ${resolve(out)}`);
    } else {
      process.stdout.write(svg);
    }
    return;
  }

  const failOn = (args.values['fail-on'] as string) ?? 'error';
  const threshold = failOn === 'none' ? -1 : levelRank(failOn as Level);

  if (args.values.json) {
    const json = JSON.stringify(report, null, 2);
    if (args.values.out) {
      writeFileSync(resolve(args.values.out as string), json);
    } else {
      process.stdout.write(`${json}\n`);
    }
  } else {
    const text = formatReport(report, args.input);
    if (args.values.out) {
      writeFileSync(resolve(args.values.out as string), `${text}\n`);
    } else {
      console.log(text);
    }
  }

  const failing = report.findings.some((f) => levelRank(f.level) <= threshold && threshold >= 0);
  // exitCode 而不是 exit —— process.exit 会把管道里没写完的截断 ✗(JSON 会缺尾巴)
  if (threshold >= 0 && failing) process.exitCode = 1;
}
