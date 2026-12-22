import type { Category, Finding } from './types';

export const CATEGORY_ORDER: Category[] = ['color', 'typography', 'spacing', 'size', 'position', 'radius', 'text'];

export const CATEGORY_LABEL: Record<Category, string> = {
  color: 'Colour',
  typography: 'Typography',
  spacing: 'Spacing',
  size: 'Size',
  position: 'Position',
  radius: 'Radius',
  text: 'Text',
};

/** CSS custom property holding the category's key colour (defined in globals.css). */
export function categoryVar(c: Category): string {
  return `var(--cat-${c})`;
}

/** Top-level findings grouped by category, in display order. */
export function groupFindings(findings: Finding[]): { category: Category; findings: Finding[] }[] {
  return CATEGORY_ORDER.map((category) => ({ category, findings: findings.filter((f) => f.category === category) }))
    .filter((g) => g.findings.length > 0);
}

/** Every finding including nested related ones, depth first. */
export function flattenFindings(findings: Finding[]): Finding[] {
  return findings.flatMap((f) => [f, ...flattenFindings(f.related)]);
}

export function countByCategory(findings: Finding[]): { category: Category; count: number }[] {
  return groupFindings(findings).map((g) => ({ category: g.category, count: g.findings.length }));
}

/** Properties where the same wrong value on many layers usually has one cause, such as a font that didn't load. */
const REPEATABLE = new Set(['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'color', 'fill', 'stroke', 'cornerRadius']);

/** Puts findings with the same property, design value and page value together, biggest groups first. */
export function groupRepeats(findings: Finding[]): { lead: Finding; same: Finding[] }[] {
  const groups = new Map<string, { lead: Finding; same: Finding[] }>();
  for (const f of findings) {
    const key = REPEATABLE.has(f.property) ? `${f.property}|${f.design}|${f.page}` : f.id;
    const g = groups.get(key);
    if (g) g.same.push(f);
    else groups.set(key, { lead: f, same: [] });
  }
  return [...groups.values()].sort((a, b) => b.same.length - a.same.length);
}
