# VisionLint

> **Give AI eyes with rulers** — deterministic SVG guidelines and layout checks for
> multimodal design agents.

A vision model can *look* at a layout but it cannot *measure* it. It will say
"the left edge looks a bit off" without knowing whether that is 3.5px or 35px, or
which two elements are involved. VisionLint takes that job away from the model.

```
design ─► deterministic geometry ─► an image with red/green rulers ─► VLM review ─► fixes
          (Rust/TS, byte-for-byte reproducible)   (the VLM only looks, never computes)
```

**Do not use image recognition for objective judgements.** The browser has already
computed every box and every computed style — zero false positives, no training,
extremely fast. Image recognition only pays off for two things: ① pixel
regression against a previous deploy ② subjective style judgement. **Those are
review, not lint.**

## Install

```sh
npm i -g visionlint        # provides both `vlint` and `visionlint`
npx visionlint check ./design.svg
```

Checking a web page needs a browser — **the system Chrome is enough** (`CHROME_PATH`
points at a different one).

A **version-pinned Chromium** only matters in **CI, for regression comparison**: run the
same code a day later, the browser upgraded, and the result changed — now you cannot tell
whether the page changed or the engine did.

```sh
npx playwright install chromium   # optional
```

## Three minutes

The full version is [`docs/getting-started.md`](docs/getting-started.md).

```sh
npm i -g visionlint        # provides both `vlint` and `visionlint`
vlint check ./design.svg
vlint skill --out ~/.claude/skills/visionlint/SKILL.md   # drop it into your own agent
```

## Use

```sh
vlint check ./design.svg                       # a vector design
vlint check ./landing.html                     # a local page
vlint check https://example.com               # a live page
vlint check ./design.svg --json                # machine readable
vlint overlay ./design.svg --out overlay.svg   # guidelines only
vlint overlay ./design.svg --for-ai --out merged.svg   # merged into the design, for a VLM
vlint rules                                    # list the rules
vlint check https://example.com --screenshot shot.png   # and bring back a picture
```

Three levels: **error = the information cannot be read** (overlap, overflow,
truncation), **warn = it looks off** (misalignment, small tap targets, tiny text),
**info = style advice** (font size jumps, too many hues).

Exit codes: `0` pass / `1` findings at or above `--fail-on` / `2` error / `3` usage.

## Two channels, one set of rules

| Input | How it is measured | By what |
|---|---|---|
| `.svg` | exact boxes, transforms, strokes, bundled font | a Rust module compiled to wasm |
| `.html` / URL | `getBoundingClientRect` + `getComputedStyle` + semantics | headless Chrome over CDP |

Both channels produce the same **LayoutTree IR**, so there is exactly one rule
set. See [`docs/specs/ir.md`](docs/specs/ir.md).

## False positives are the death of this class of tool

So every rule has to be suppressible, and exemptions are data rather than code:

```json
{
  "probe": {
    "panelSelectors": ["#panel.on"],
    "offCanvasSelectors": ["#panel"]
  },
  "ignore": [
    { "rule": "tap", "selector": ".gh-link" },
    { "rule": "overlap", "selector": ".carbon-text", "urls": ["/guide"] }
  ]
}
```

```sh
vlint check https://example.com --config visionlint.config.json
```

A worked example lives in [`examples/nameprice.json`](examples/nameprice.json).

## Rules

| id | level | what it says |
|---|---|---|
| `overlap` | error | two pieces of text are on top of each other |
| `overflow` | error | an element runs past the screen |
| `truncated` | warn | text is cut off |
| `tiny` | warn | text is too small |
| `tap` | warn | the clickable area is too small |
| `align` / `align-top` | warn | siblings in a group are not lined up |
| `grid` | warn | a position misses the base grid (SVG channel) |
| `jump` | info | font size jumps a tier |
| `hues` | info | too many hues on one screen |
| `color-60-30-10` | info | no dominant colour, or too many colours |
| `contrast` | error | text contrast misses WCAG AA (DOM channel) |
| `a11y-name` | warn | a control with no accessible name — a screen reader cannot say what it is (DOM channel) |
| `a11y-field` | warn | a form control with no label (DOM channel) |
| `page-title` / `page-description` / `page-canonical` / `page-lang` | warn | missing page-level furniture (DOM channel) |
| `seo-title` / `seo-description` | warn | title or description too long or too short (DOM channel) |
| `seo-canonical` | warn | the canonical link is not an absolute URL (DOM channel) |
| `seo-social` | warn | the share card is incomplete, or its og:image is an SVG (DOM channel) |
| `seo-jsonld` | warn | structured data does not parse, or has no @type (DOM channel) |
| `seo-heading` | warn | no h1, or more than one (DOM channel) |

Definitions and thresholds: [`docs/specs/rules.md`](docs/specs/rules.md).

## "Do these two look alike?"

Given a set of icons, which two can a user not tell apart? The geometric rules measure a
**single** icon; this one measures **between** two — both can be perfectly compliant and
still collide on the page:

```sh
vlint alike ./icons --at 24
```

It rasterises to the target size first, then compares three signals (colour, luminance
gradient, ink gradient); all three have to be high. Sub-directories are the groups, and
only icons in the same group are compared. The threshold is a list for a human to look at,
not a standard:

```sh
vlint alike ./icons --at 24 --threshold 0.85   # lower the bar, catch more
```

How it is measured, where the thresholds come from, and the measured numbers:
[`docs/likeness.md`](docs/likeness.md).

## Guideline presets

A preset is not a rule — rules find problems, presets show you where to look:

```sh
vlint overlay ./design.svg --preset golden-spiral --out spiral.svg
vlint overlay ./design.svg --preset icon-grid --out grid.svg
```

**golden-spiral** draws the logarithmic golden spiral (length times φ every quarter
turn); **icon-grid** draws a ten by ten unit grid with the 20/20/30/30/60 key
squares marked.

## Writing your own rule

A rule is a pure function from the collected tree to findings. The whole
contract is `defineRule`:

```js
import { defineRule } from 'visionlint';

export default defineRule({
  id: 'safe-margin',
  level: 'warn',
  needs: [],
  run(tree, cfg) {
    return [];
  },
});
```

```sh
vlint check ./design.svg --rules ./my-rules
```

A rule **must not touch the filesystem, npm, the clock or global state** — that
is what makes the same rule produce the same answer in the terminal, at the edge
and in a browser. Full guide and a worked example: [`docs/rules.md`](docs/rules.md).

## Determinism

The same input must produce byte-identical guidelines: no timestamps, no
randomness, no version strings; one float formatter; a total order over
findings; no hash-map iteration on the output path.

**The engine is part of the result** — `engine.browser` in the JSON report records which
browser produced the numbers. When two machines disagree, check it first: was the engine
different, or the rules?

## For agents

There is a ready-made skill in the repository — clone it and it is there
(`.claude/skills/visionlint/`), or print it with `vlint skill`. The short version:

> **You can't see pixels. Take the ruler.**

The JSON output carries the node indices, the measured evidence, and the
guidelines to draw for every finding, so it can be turned straight into edits.

## Try it in a browser

[x-cmd.com/visionlint/playground](https://x-cmd.com/visionlint/playground/) — drop
an SVG in and see the guidelines straight away. **It runs the same core**: the wasm
module parses, the same rules judge, the same renderer draws.

## Repository layout

```
packages/visionlint/     one npm package, four directories
  src/                IR types + rule engine + guideline renderer (pure, no heavy deps)
  src/probe/          DOM channel: in-page probe + Chrome CDP driver
  src/svg/            SVG channel: the usvg wasm module
  src/cli/            the vlint command
  playground/         the browser version (native ES modules, no bundler)
crates/                Rust: the usvg collection layer (native and wasm, one source)
```

## Fonts for other scripts

The bundled face covers **Latin plus the GB2312 level-1 set (3755 common Chinese
characters)**, so a Chinese design measures correctly out of the box — no extra
font to install. The font is not baked into the wasm module (that would triple
its size); it ships with the package and is handed to the parser at runtime.

To use a different one:

```sh
vlint check ./design.svg --font /path/to/YourFont.ttf
```

**Why bundle a font at all**: the font decides the text metrics, and the metrics
decide the findings. The same design measuring differently on your machine and
in CI means the result cannot be reproduced.

## Licence

MIT OR Apache-2.0. The bundled font is a subset of Inter (SIL OFL 1.1) — see
`crates/visionlint-svg-core/fonts/OFL.txt`.

## Related

- Site: x-cmd.com/visionlint
