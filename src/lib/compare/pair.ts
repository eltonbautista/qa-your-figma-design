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

/** Letter pairs of the start of a text. The first 200 letters are enough to recognise it. */
function letterPairs(s: string): string[] {
  const t = normalizeText(s.slice(0, 400)).replace(/ /g, '').slice(0, 200);
  return Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2));
}

/** Shared letter pairs, 0 (nothing in common) to 1 (same letters in the same order). */
export function similarity(a: string, b: string): number {
  return pairOverlap(letterPairs(a), letterPairs(b));
}
function pairOverlap(left: string[], right: string[]): number {
  // Very different lengths can't be similar, so skip the counting.
  if (Math.min(left.length, right.length) * 3 < Math.max(left.length, right.length)) return 0;
  if (left.length === 0 || right.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const g of right) counts.set(g, (counts.get(g) ?? 0) + 1);
  let shared = 0;
  for (const g of left) {
    const n = counts.get(g) ?? 0;
    if (n > 0) {
      shared++;
      counts.set(g, n - 1);
    }
  }
  return (2 * shared) / (left.length + right.length);
}

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a.w * a.h + b.w * b.h - w * h);
}

/** Upper limit on candidate matches, so thousands of identical labels can't exhaust memory or time. */
const MAX_EDGES = 300_000;
/** Comparing letters is the slow step, so it has a lower limit. Real pages need a few thousand. */
const MAX_SIMILARITY = 50_000;
const SIMILAR_TEXT = 0.6;
const SAME_PLACE = 0.6;
/** Edited copy is only matched this close to where the design puts it (sum of x and y distance). */
const NEARBY_PX = 400;

/**
 * Text that was edited on one side: similar words nearby, or different words of the same size in
 * the same spot. Only layers and elements the exact passes left over are considered.
 */
function pairChangedCopy(design: DesignElement[], page: PageElement[], pairs: Pairs, usedPage: Set<string>): void {
  const left = page.filter((p) => !usedPage.has(p.id) && normalizeText(p.fullText ?? p.text ?? '') !== '');
  const edges: { d: string; p: string; score: number }[] = [];
  let compared = 0;
  const grams = new Map<string, string[]>();
  const pageGrams = (p: PageElement) => {
    let g = grams.get(p.id);
    if (!g) grams.set(p.id, (g = letterPairs(p.fullText ?? p.text ?? '')));
    return g;
  };
  for (const d of design) {
    if (d.ignored || d.text === undefined || pairs.has(d.id) || normalizeText(d.text) === '') continue;
    const wanted = letterPairs(d.text);
    for (const p of left) {
      if (edges.length >= MAX_EDGES) break;
      const near = Math.abs(d.box.x - p.box.x) + Math.abs(d.box.y - p.box.y) <= NEARBY_PX;
      const sim = near && compared++ < MAX_SIMILARITY ? pairOverlap(wanted, pageGrams(p)) : 0;
      const place = d.font?.size === p.font.size ? overlap(d.box, p.box) : 0;
      if ((near && sim >= SIMILAR_TEXT) || place >= SAME_PLACE) edges.push({ d: d.id, p: p.id, score: sim + place });
    }
  }
  edges.sort((a, b) => b.score - a.score);
  for (const e of edges) {
    if (pairs.has(e.d) || usedPage.has(e.p)) continue;
    pairs.set(e.d, e.p);
    usedPage.add(e.p);
  }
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
  //    A second pass uses text that runs through inline children (`<h1>Big <em>news</em></h1>`).
  const usedPage = new Set<string>();
  const pairByText = (textOf: (p: PageElement) => string | undefined) => {
    const pageTexts = page
      .filter((p) => !usedPage.has(p.id) && (textOf(p) ?? '').trim() !== '')
      .map((p) => ({ p, norm: normalizeText(textOf(p)!) }));
    const edges: { d: string; p: string; dist: number }[] = [];
    for (const d of design) {
      if (d.ignored || d.text === undefined || pairs.has(d.id)) continue;
      const norm = normalizeText(d.text);
      if (norm === '') continue;
      for (const { p, norm: pn } of pageTexts) {
        if (edges.length >= MAX_EDGES) break;
        if (pn === norm || (d.truncated && pn.startsWith(norm))) {
          edges.push({ d: d.id, p: p.id, dist: boxDistance(d.box, p.box) });
        }
      }
    }
    edges.sort((a, b) => a.dist - b.dist);
    for (const e of edges) {
      if (pairs.has(e.d) || usedPage.has(e.p)) continue;
      pairs.set(e.d, e.p);
      usedPage.add(e.p);
    }
  };
  pairByText((p) => p.text);
  pairByText((p) => p.fullText);
  pairChangedCopy(design, page, pairs, usedPage);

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
