import type { LayoutTree } from '../ir.js';
import { getSvgModule, instantiateSvg, parseSvgBytes } from './wasm.js';

export { getSvgModule, instantiateSvg, parseSvgBytes, type SvgExports } from './wasm.js';

/**
 * Parse an SVG document into the LayoutTree IR.
 *
 * The heavy lifting (exact path and text boxes, transforms, strokes) happens
 * in the usvg wasm module; this is just the boundary.
 */
export async function parseSvg(
  bytes: Uint8Array,
  wasmBytes?: BufferSource,
  fontBytes?: Uint8Array,
): Promise<LayoutTree> {
  const instance = await getSvgModule(wasmBytes);
  const json = parseSvgBytes(instance, bytes, fontBytes);

  const parsed = JSON.parse(json) as LayoutTree | { error: string };
  if ('error' in parsed) throw new Error(parsed.error);
  return parsed;
}
