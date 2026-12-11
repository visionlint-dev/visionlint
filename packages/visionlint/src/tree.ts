import type { LayoutNode, LayoutTree } from './ir.js';

/** Human label for a node: its text, else its id, else a positional fallback. */
export function labelOf(node: LayoutNode): string {
  const t = node.text?.trim();
  if (t) return t.length > 40 ? `${t.slice(0, 40)}…` : t;
  if (node.id) return node.id;
  return `元素#${node.index}`;
}

/** True when the node holds text of its own (not aggregated from descendants). */
export function hasText(node: LayoutNode): boolean {
  return !!node.text && node.text.trim().length >= 2;
}

/** True when `ancestor` is on `node`'s ancestor chain. */
export function isAncestor(tree: LayoutTree, ancestor: number, node: number): boolean {
  let p = tree.nodes[node]?.parent;
  while (p !== null && p !== undefined) {
    if (p === ancestor) return true;
    p = tree.nodes[p]?.parent ?? null;
  }
  return false;
}

/**
 * Nodes that make sense to line up against each other.
 *
 * Text-bearing nodes always qualify. Shapes qualify too, because in a vector
 * design the thing you align is a card, not a glyph.
 */
export function isAlignable(node: LayoutNode): boolean {
  if (node.kind === 'group') return false;
  if (hasText(node)) return true;
  return node.kind === 'rect' || node.kind === 'path' || node.kind === 'image';
}

/** All nodes holding text of their own. */
export function textNodes(tree: LayoutTree): LayoutNode[] {
  return tree.nodes.filter(hasText);
}
