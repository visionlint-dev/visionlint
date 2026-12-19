/**
 * The usvg wasm module.
 *
 * Hand-rolled C ABI rather than wasm-bindgen: the surface is one function
 * that takes bytes and returns JSON, so a build step we would have to install
 * everywhere is not worth it.
 */

export interface SvgExports {
  memory: WebAssembly.Memory;
  vlint_svg_parse(ptr: number, len: number): number;
  vlint_svg_parse_with_font(
    ptr: number,
    len: number,
    fontPtr: number,
    fontLen: number,
  ): number;
  vlint_svg_free(ptr: number): void;
  vlint_svg_raster(ptr: number, len: number, size: number): number;
}

let cached: WebAssembly.Instance | null = null;

/** Instantiate the module from raw wasm bytes. Works in Node and in a browser. */
export async function instantiateSvg(wasmBytes: BufferSource | Uint8Array): Promise<WebAssembly.Instance> {
  const { instance } = await WebAssembly.instantiate(wasmBytes as unknown as BufferSource, {});
  return instance;
}

/** Instantiate once and reuse. */
export async function getSvgModule(wasmBytes?: BufferSource | Uint8Array): Promise<WebAssembly.Instance> {
  if (cached) return cached;
  const bytes = wasmBytes ?? (await defaultWasmBytes());
  cached = await instantiateSvg(bytes);
  return cached;
}

async function defaultWasmBytes(): Promise<Uint8Array> {
  const { readFile } = await import('node:fs/promises');
  const { fileURLToPath } = await import('node:url');
  const path = fileURLToPath(new URL('../../wasm/visionlint_svg_core.wasm', import.meta.url));
  return new Uint8Array(await readFile(path));
}

/** Call the module with SVG bytes and get JSON back. */
export function parseSvgBytes(
  instance: WebAssembly.Instance,
  svg: Uint8Array,
  font?: Uint8Array,
): string {
  const exports = instance.exports as unknown as SvgExports;
  const memory = exports.memory;

  // Put the input at the end of linear memory so we never collide with the
  // allocator. Growing wasm memory does not relocate what is already there,
  // so the pointer stays valid across the call.
  const needed = svg.length;
  if (needed > 0) {
    const pages = Math.ceil(needed / 65536);
    memory.grow(pages);
  }
  const base = memory.buffer.byteLength - needed;
  new Uint8Array(memory.buffer).set(svg, base);

  let outPtr: number;
  if (font && font.length) {
    const fontBytes = font.length;
    memory.grow(Math.ceil(fontBytes / 65536));
    const fontBase = memory.buffer.byteLength - fontBytes;
    new Uint8Array(memory.buffer).set(font, fontBase);
    outPtr = exports.vlint_svg_parse_with_font(base, needed, fontBase, fontBytes);
  } else {
    outPtr = exports.vlint_svg_parse(base, needed);
  }
  if (!outPtr) throw new Error('SVG 解析器没有返回结果');

  const view = new DataView(memory.buffer);
  const len = view.getUint32(outPtr, true);
  const bytes = new Uint8Array(memory.buffer, outPtr + 4, len);
  const json = new TextDecoder().decode(bytes);
  exports.vlint_svg_free(outPtr);
  return json;
}

/**
 * Rasterise an SVG into RGBA pixels.
 *
 * `size` is the target width in pixels — the drawing is scaled to fit a
 * square canvas of that size, centred, never stretched.
 *
 * The pixels are premultiplied, the same layout the canvas API uses.
 */
export function rasterizeSvgBytes(
  instance: WebAssembly.Instance,
  svg: Uint8Array,
  size: number,
): { width: number; height: number; data: Uint8Array } {
  const exports = instance.exports as unknown as SvgExports;
  const memory = exports.memory;

  const needed = svg.length;
  if (needed > 0) {
    const pages = Math.ceil(needed / 65536);
    memory.grow(pages);
  }
  const base = memory.buffer.byteLength - needed;
  new Uint8Array(memory.buffer).set(svg, base);

  const outPtr = exports.vlint_svg_raster(base, needed, size);
  if (!outPtr) throw new Error('SVG 栅格化没有返回结果');

  const view = new DataView(memory.buffer);
  const len = view.getUint32(outPtr, true);
  const bytes = new Uint8Array(memory.buffer, outPtr + 4, len).slice();
  exports.vlint_svg_free(outPtr);

  // 出错时那边回的是一段 JSON,不是像素 —— 认出来再报
  if (len > 0 && bytes[0] === 0x7b) {
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as { error?: string };
    throw new Error(parsed.error || 'SVG 栅格化失败');
  }

  const side = Math.max(1, size);
  return { width: side, height: side, data: bytes };
}
