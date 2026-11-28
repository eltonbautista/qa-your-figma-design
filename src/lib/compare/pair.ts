import type { Box, DesignElement, PageElement, Pairs } from '@/lib/types';

/** Sum of absolute differences of x, y, w and h. 0 means identical boxes. */
export function boxDistance(a: Box, b: Box): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h);
}

/** Collapse whitespace, lower-case, and strip a trailing ellipsis ("…" or "..."). */
export function normalizeText(s: string): string {
  return s
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/(…|\.\.\.)$/, '')
    .trim();
}

/** How many page ancestors above the lowest common ancestor a container may pair to. */
const MAX_ANCESTOR_HOPS = 3;

const DOCUMENT_TAGS = new Set(['html', 'body']);

/** Page ancestors of `id`, nearest first, starting with `id` itself. */
function chain(id: string, byId: Map<string, PageElement>): string[] {
  const out: string[] = [];
  for (let cur: string | null = id; cur !== null; cur = byId.get(cur)?.parentId ?? null) out.push(cur);
  return out;
}

/** Lowest common ancestor of two or more page elements (null if they share none). */
function lowestCommonAncestor(ids: string[], byId: Map<string, PageElement>): string | null {
  const [first, ...rest] = ids.map((id) => chain(id, byId));
  const restSets = rest.map((c) => new Set(c));
  return first.find((id) => restSets.every((s) => s.has(id))) ?? null;
}

/**
 * Map each design element to the page element that renders it.
 * 1. Text layers pair by normalised text (prefix match when the design text is truncated),
 *    nearest box wins, each page element used at most once (greedy over all candidate edges).
 * 2. Containers pair bottom-up from their paired children: the LCA of the children's page
 *    elements and up to 3 of its ancestors (plus the child's element itself when only one
 *    child is paired), choosing the closest box. Containers may share a page element.
 * Ignored design elements are never paired.
 */
export function pairElements(
  design: DesignElement[],
  page: PageElement[],
): { pairs: Pairs; unpaired: { design: number; page: number } } {
  const pairs: Pairs = new Map();
  const pageById = new Map(page.map((p) => [p.id, p]));
  const designById = new Map(design.map((d) => [d.id, d]));

  // 1. Text
  const pageTexts = page
    .filter((p) => p.text !== undefined && p.text.trim() !== '')
    .map((p) => ({ p, norm: normalizeText(p.text!) }));
  const edges: { d: string; p: string; dist: number }[] = [];
  for (const d of design) {
    if (d.ignored || d.text === undefined) continue;
    const norm = normalizeText(d.text);
    if (norm === '') continue;
    for (const { p, norm: pn } of pageTexts) {
      if (pn === norm || (d.truncated && pn.startsWith(norm))) {
        edges.push({ d: d.id, p: p.id, dist: boxDistance(d.box, p.box) });
      }
    }
  }
  edges.sort((a, b) => a.dist - b.dist);
  const usedPage = new Set<string>();
  for (const e of edges) {
    if (pairs.has(e.d) || usedPage.has(e.p)) continue;
    pairs.set(e.d, e.p);
    usedPage.add(e.p);
  }

  // 2. Containers, deepest first so children are resolved before their parents.
  const depth = (d: DesignElement): number => {
    let n = 0;
    for (let cur = d.parentId; cur !== null; cur = designById.get(cur)?.parentId ?? null) n++;
    return n;
  };
  const containers = design
    .filter((d) => !d.ignored && d.childIds.length > 0 && !pairs.has(d.id))
    .map((d) => ({ d, depth: depth(d) }))
    .sort((a, b) => b.depth - a.depth)
    .map((x) => x.d);
  for (const c of containers) {
    const childPages = c.childIds
      .filter((id) => !designById.get(id)?.ignored)
      .map((id) => pairs.get(id))
      .filter((id): id is string => id !== undefined);
    if (childPages.length === 0) continue;
    const unique = [...new Set(childPages)];
    const lca =
      unique.length === 1 ? (pageById.get(unique[0])?.parentId ?? null) : lowestCommonAncestor(unique, pageById);
    let candidates = lca === null ? [] : chain(lca, pageById).slice(0, MAX_ANCESTOR_HOPS + 1);
    if (unique.length === 1) candidates.push(unique[0]);
    // <body> and <html> are sized by the viewport, which is set to the frame size, so they match a
    // root frame by construction. Use them only when nothing else is available.
    const inDocument = candidates.filter((id) => !DOCUMENT_TAGS.has(pageById.get(id)!.tag));
    if (inDocument.length > 0) candidates = inDocument;
    let best: string | null = null;
    let bestDist = Infinity;
    for (const id of candidates) {
      const dist = boxDistance(c.box, pageById.get(id)!.box);
      if (dist < bestDist) {
        best = id;
        bestDist = dist;
      }
    }
    if (best !== null) pairs.set(c.id, best);
  }

  const pairedPage = new Set(pairs.values());
  return {
    pairs,
    unpaired: {
      design: design.filter((d) => !d.ignored && !pairs.has(d.id)).length,
      page: page.filter((p) => !pairedPage.has(p.id)).length,
    },
  };
}
