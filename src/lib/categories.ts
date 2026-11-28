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
