import type { TreeNode } from '../lib/merkle';

export interface Placed {
  node: TreeNode;
  x: number;
  y: number;
}
export interface Edge {
  from: Placed; // child
  to: Placed; // parent
  promoted: boolean; // child skips one or more levels (RFC 6962 promotion)
}

/** leaves evenly spaced on one baseline; parents centred over children */
export function layoutTree(root: TreeNode, x0: number, x1: number, yLeaf: number, levelGap: number) {
  const n = root.hi - root.lo;
  const step = n > 1 ? (x1 - x0) / (n - 1) : 0;
  const placed = new Map<string, Placed>();
  const edges: Edge[] = [];
  const visit = (node: TreeNode): Placed => {
    let x: number;
    if (!node.left || !node.right) x = n > 1 ? x0 + node.lo * step : (x0 + x1) / 2;
    else {
      const l = visit(node.left);
      const r = visit(node.right);
      x = (l.x + r.x) / 2;
      const p: Placed = { node, x, y: yLeaf - node.height * levelGap };
      edges.push({ from: l, to: p, promoted: node.height - node.left.height > 1 });
      edges.push({ from: r, to: p, promoted: node.height - node.right.height > 1 });
      placed.set(node.id, p);
      return p;
    }
    const p: Placed = { node, x, y: yLeaf - node.height * levelGap };
    placed.set(node.id, p);
    return p;
  };
  visit(root);
  return { placed, edges };
}
