import { pairElements } from '@/lib/compare/pair';
import { compareElements } from '@/lib/compare/rules';
import { suppressKnockOn } from '@/lib/compare/suppress';
import { matchesIgnore } from '@/lib/figma/normalize';
import type { Coverage, DesignElement, DesignSource, Finding, PageElement, QaResult } from '@/lib/types';

/** Below this share of text layers found, the design and the page are probably not the same screen. */
export const MIN_COVERAGE = 0.5;

/** False when too little matched for the findings (or their absence) to mean anything. */
export function isConclusive(c: Coverage | undefined): boolean {
  return !c || (c.totalText > 0 && c.matchedText / c.totalText >= MIN_COVERAGE);
}

/** Marks layers whose name matches a pattern, and everything inside them, as ignored. */
export function applyIgnore(elements: DesignElement[], patterns: string[]): DesignElement[] {
  if (patterns.length === 0) return elements;
  const ignored = new Set<string>();
  // Parents come before children, so one pass is enough.
  return elements.map((e) => {
    const skip = e.ignored || (e.parentId !== null && ignored.has(e.parentId)) || matchesIgnore(e.name, patterns);
    if (skip) ignored.add(e.id);
    return skip ? { ...e, ignored: true } : e;
  });
}

/** Enough for any real page. Keeps a made-up design from producing hundreds of megabytes. */
const MAX_FINDINGS = 1000;

/** Compares a design with a captured page. Pure: no network, no browser, no files. */
export function checkDesign(
  design: Pick<DesignSource, 'elements' | 'tokens'>,
  page: PageElement[],
): { findings: Finding[]; unpaired: QaResult['unpaired']; coverage: Coverage } {
  const { pairs, unpaired } = pairElements(design.elements, page);
  const findings = suppressKnockOn(compareElements(design.elements, page, pairs, design.tokens).slice(0, MAX_FINDINGS), design.elements);
  const texts = design.elements.filter((d) => !d.ignored && d.text !== undefined && d.text.trim() !== '');
  const missing = texts.filter((d) => !pairs.has(d.id));
  return {
    findings,
    unpaired,
    coverage: {
      matchedText: texts.length - missing.length,
      totalText: texts.length,
      missing: missing.map((d) => ({ id: d.id, path: d.path, text: d.text!.slice(0, 200), box: d.box })),
    },
  };
}
