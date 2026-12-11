---
name: visionlint
description: Deterministic layout checks and SVG guidelines for design files and web pages. Use when checking a .svg design, auditing a page or landing page for layout problems (overlap, overflow, misalignment, tiny text, small tap targets), or when you need exact geometry instead of guessing from a screenshot.
---

# VisionLint: measure, don't guess

**You can't see pixels. Take the ruler.**

A vision model can look at a layout but it cannot measure it. When one says "the
left edge looks a bit off", you have no way to know whether that is 3.5px or 35px,
or which two elements are involved. **Anything that can be measured should not be
guessed.**

## When to use it

- Checking the layout of a `.svg` design (alignment, grid, overflow, overlap)
- Auditing a web page or landing page (clipped text, overlapping text, content
  running past the screen, tap targets that are too small)
- Producing an image "with rulers" for a vision model instead of letting it eyeball

**When not to**: subjective style judgement (is this page too empty, do the colours
harmonise) — that is review, not lint. Pixel regression against a previous deploy —
that belongs to screenshot tooling.

## Commands

```sh
npm i -g visionlint          # or npx visionlint
vlint check <input>          # .svg / .html / https://url
vlint check <input> --json   # machine readable
vlint overlay <input> --out overlay.svg
vlint rules
```

Every finding in `--json` carries `rule`, `level`, `message`, `nodes` (node
indices), `detail` (the measured evidence) and `guidelines` (what to draw).
**Those indices can be turned straight into edits.**

## Three levels

| Level | Meaning | Examples |
|---|---|---|
| `error` | the information cannot be read | text on top of text, content past the screen, clipped text |
| `warn` | it looks off | siblings not lined up, tap target too small, text too small |
| `info` | style advice | font size jumps a tier, too many hues on one screen |

**By default the exit code is 1 only on `error`.** To fail CI on `warn`, add
`--fail-on warn`.

## False positives

False positives are the death of this class of tool. **If it is deliberate, put it
in the exemption config** rather than changing a rule:

```json
{ "ignore": [{ "rule": "tap", "selector": ".gh-link" }] }
```

```sh
vlint check <input> --config visionlint.config.json
```

An exemption matches when all three hold: the rule is equal, and (urls is absent
or the url contains one of them), and (selector is absent or it matches).

## Checking a web page needs a browser

Use a **version-pinned Chromium**, otherwise the result moves with whichever
Chrome is installed on the machine:

```sh
npx playwright install chromium
```

Point at a different one with `--chrome /path/to/chrome`.

## Feeding a vision model

```sh
vlint overlay design.svg --for-ai --out merged.svg
```

Merges the guidelines **into** the design (drawn on top, each line sitting on a
translucent white halo so it stays visible on any background), producing one
image with rulers on it.

## Reading the output

- **Rules listed under `skipped` did not run — they did not pass.** A rule is
  skipped when the channel cannot support it (the SVG channel has no DOM
  semantics, so `tap` cannot run). **Never read "did not run" as "no problems".**
- **Coordinates are in user space** (the SVG viewBox, or the page viewport), not
  device pixels.
- `element#123` in a message means that element has neither an id nor text — use
  the `nodes` index to locate it.
- **`engine.browser` in the JSON is the browser that produced the numbers.** When
  two machines disagree, check it first: it may be a different engine version
  rather than a rule change.

## More

- Rule definitions and thresholds: [`docs/specs/rules.md`](docs/specs/rules.md)
- The IR contract between collection and judging: [`docs/specs/ir.md`](docs/specs/ir.md)
