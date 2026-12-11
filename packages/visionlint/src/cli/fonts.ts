import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

let cached: Uint8Array | null | undefined;

/**
 * The bundled face: Latin plus the 3755 common Chinese characters.
 *
 * It is not baked into the wasm module — that would make the wasm three times
 * heavier for every user, most of whose designs are Latin. Instead the font
 * travels with the package and is handed to the parser at runtime, which is
 * also how `--font` overrides it.
 */
export function bundledFont(): Uint8Array | undefined {
  if (cached !== undefined) return cached ?? undefined;

  const path = fileURLToPath(
    new URL('../../fonts/NotoSansSC-Regular-Subset.ttf', import.meta.url),
  );
  if (!existsSync(path)) {
    cached = null;
    return undefined;
  }
  cached = new Uint8Array(readFileSync(path));
  return cached;
}

/** The path the bundled font lives at, for messages. */
export function bundledFontPath(): string {
  return join(
    fileURLToPath(new URL('.', import.meta.url)),
    '..',
    '..',
    'fonts',
    'NotoSansSC-Regular-Subset.ttf',
  );
}
