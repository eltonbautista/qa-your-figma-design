import type { DesignElement, Finding } from '@/lib/types';

/**
 * Fold knock-on `size` findings into the nearest non-root design ancestor that has a finding of its
 * own (a child resized because its parent was resized). Every other category stays top-level:
 * position, spacing etc. are measured relative to the parent, so they are not knock-ons.
 * Returns top-level findings in their original order, with folded findings in `related`.
 */
export function suppressKnockOn(findings: Finding[], design: DesignElement[]): Finding[] {
  const designById = new Map(design.map((d) => [d.id, d]));
  const copies = findings.map((f) => ({ ...f, related: [...f.related] }));
  const firstByNode = new Map<string, Finding>();
  for (const f of copies) if (!firstByNode.has(f.figmaNodeId)) firstByNode.set(f.figmaNodeId, f);

  const host = (f: Finding): Finding | undefined => {
    for (let id = designById.get(f.figmaNodeId)?.parentId ?? null; id !== null; ) {
      const parentId = designById.get(id)?.parentId ?? null;
      // The root frame is never a host: any finding on it would swallow every size finding.
      const h = parentId === null ? undefined : firstByNode.get(id);
      if (h) return h;
      id = parentId;
    }
    return undefined;
  };

  const top: Finding[] = [];
  for (const f of copies) {
    const h = f.category === 'size' ? host(f) : undefined;
    if (h) h.related.push(f);
    else top.push(f);
  }
  return top;
}
