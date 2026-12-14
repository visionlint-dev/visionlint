import type { Capabilities, LayoutNode, LayoutTree, NodeKind, Position } from '../ir.js';
import { IR_VERSION } from '../ir.js';
import type { RawProbe } from './browser.js';

/**
 * Turn what the probe measured into the IR.
 *
 * Pure mapping — no judgement happens here.
 */

export function toTree(raw: RawProbe): LayoutTree {
  const nodes: LayoutNode[] = (raw.els as Array<Record<string, unknown>>).map((e, i) => {
    const node: LayoutNode = {
      index: i,
      id: String(e.id ?? ''),
      kind: (e.kind as NodeKind) ?? 'unknown',
      rect: {
        x: Number(e.x ?? 0),
        y: Number(e.y ?? 0),
        width: Number(e.width ?? 0),
        height: Number(e.height ?? 0),
      },
      parent: (e.parent as number | null) ?? null,
      children: [],
      z: i,
    };

    const text = e.text as string | undefined;
    if (text) node.text = text;
    if (e.fontSize !== undefined) node.fontSize = e.fontSize as number;
    if (e.fontWeight !== undefined) node.fontWeight = e.fontWeight as number;
    if (e.color !== undefined) node.color = e.color as LayoutNode['color'];
    if (e.background !== undefined) node.background = e.background as LayoutNode['background'];
    if (e.opacity !== undefined) node.opacity = e.opacity as number;
    if (e.position !== undefined) node.position = e.position as Position;
    if (e.display !== undefined) node.display = e.display as string;
    if (e.overflowX !== undefined) node.overflowX = e.overflowX as LayoutNode['overflowX'];
    if (e.scrollWidth !== undefined) node.scrollWidth = e.scrollWidth as number;
    if (e.textOverflow !== undefined) node.textOverflow = e.textOverflow as LayoutNode['textOverflow'];
    if (e.accName !== undefined) node.accName = e.accName as string;
    if (e.isField !== undefined) node.isField = e.isField as boolean;
    if (e.labelled !== undefined) node.labelled = e.labelled as boolean;
    if (e.clientWidth !== undefined) node.clientWidth = e.clientWidth as number;
    if (e.inScroller !== undefined) node.inScroller = e.inScroller as boolean;
    if (e.coveredBy !== undefined) node.coveredBy = e.coveredBy as number[];
    if (e.clickable !== undefined) node.clickable = e.clickable as boolean;
    if (e.isControl !== undefined) node.isControl = e.isControl as boolean;
    if (e.sel !== undefined) node.sel = e.sel as string;
    if (Array.isArray(e.rects) && e.rects.length) {
      node.rects = (e.rects as Array<{ x: number; y: number; width: number; height: number }>).map((r) => ({
        x: Number(r.x),
        y: Number(r.y),
        width: Number(r.width),
        height: Number(r.height),
      }));
    }
    return node;
  });

  for (const node of nodes) node.path = pathOf(node, nodes);

  for (const n of nodes) {
    if (n.parent !== null && nodes[n.parent]) nodes[n.parent]!.children.push(n.index);
  }

  const capabilities: Capabilities = {
    textMetrics: true,
    computedStyle: true,
    semantics: true,
    scrollers: true,
    transform: true,
    occlusion: true,
  };

  return {
    version: IR_VERSION,
    channel: 'dom',
    canvas: { width: raw.viewport.width, height: raw.viewport.height },
    ...(raw.pageBackground ? { background: raw.pageBackground } : {}),
    ...(raw.doc ? { doc: raw.doc } : {}),
    capabilities,
    nodes,
  };
}

/** Ancestor index chain, root first: "0.3.7". */
function pathOf(node: LayoutNode, nodes: LayoutNode[]): string {
  const parts: number[] = [];
  let cur: LayoutNode | undefined = node;
  while (cur && cur.parent !== null) {
    parts.unshift(cur.parent);
    cur = nodes[cur.parent];
  }
  parts.push(node.index);
  return parts.join('.');
}
