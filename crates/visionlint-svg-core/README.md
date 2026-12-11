# visionlint-svg-core

SVG collection for [VisionLint](https://github.com/visionlint-dev/visionlint) — parses a
vector design into the LayoutTree IR, so the same rules that judge a web page can judge
a design file.

```rust
let tree = visionlint_svg_core::parse_svg(&std::fs::read("design.svg")?)?;
println!("{}", serde_json::to_string(&tree)?);
```

Two things this crate is deliberate about:

**Text is never silently dropped.** `usvg` removes a `<text>` element entirely when no
font resolves. A dropped text node makes every text check pass by absence, which reads
as "no problems". So the font is bundled and the resolver ignores what the document asked
for — `Helvetica Neue`, `Noto Sans CJK`, whatever; it answers with the one face it was
given.

**Coordinates are in user space.** `abs_bounding_box` is in canvas pixels, which is not
the same thing as the viewBox the designer works in. Everything here is divided back into
user space.

## A font of your own

The bundled face is a Latin subset of Inter (SIL OFL 1.1). For other scripts, pass the
bytes of a font that covers them:

```rust
let font = std::fs::read("NotoSansSC.ttf")?;
let tree = visionlint_svg_core::parse_svg_with_font(&data, Some(&font))?;
```

## The wasm build

The crate also compiles to `wasm32-unknown-unknown` with a hand-written C ABI — one
function that takes bytes and returns JSON. No wasm-bindgen: the surface is small enough
that a build step everybody would have to install is not worth it.

```js
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
```

Exports: `vlint_svg_parse`, `vlint_svg_parse_with_font`, `vlint_svg_free`.

## Licence

MIT OR Apache-2.0. The bundled font is a subset of Inter, SIL OFL 1.1 — see
`fonts/OFL.txt`.
