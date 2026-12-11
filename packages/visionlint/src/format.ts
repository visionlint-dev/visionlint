/**
 * Number and text formatting for SVG output.
 *
 * Determinism is the product. The same input must produce byte-identical
 * output, so every float that reaches an attribute goes through fmtNum.
 */

/** Round to 3 decimals, drop trailing zeros, normalise -0 to 0, no exponent. */
export function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return '0';
  let s = v.toFixed(3);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  if (s === '-0' || s === '') s = '0';
  return s;
}

/** Escape text for XML content and attribute values. */
export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Rectangle right edge. */
export function right(r: { x: number; width: number }): number {
  return r.x + r.width;
}

/** Rectangle bottom edge. */
export function bottom(r: { y: number; height: number }): number {
  return r.y + r.height;
}
