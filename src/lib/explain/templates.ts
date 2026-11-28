import type { Category, Finding } from '@/lib/types';

const LABEL: Record<Category, string> = {
  color: 'colour', typography: 'typography', spacing: 'spacing', position: 'position', size: 'size', radius: 'radius', text: 'text',
};

const TITLE: Record<Category, string> = {
  color: 'Colour differs from design',
  typography: 'Typography differs from design',
  spacing: 'Spacing differs from design',
  position: 'Position differs from design',
  size: 'Size differs from design',
  radius: 'Corner radius differs from design',
  text: 'Text differs from design',
};

const CAUSE: Record<Category, string> = {
  color: 'A colour value was hard-coded or mistyped instead of using the design token.',
  typography: 'A font property was set differently from the design.',
  spacing: 'A gap or padding value was set differently from the design.',
  position: 'The element is offset from where the design places it.',
  size: 'The element has a different width or height than the design.',
  radius: 'A border-radius value differs from the design.',
  text: 'The text content or truncation behaviour differs from the design.',
};

function explain(f: Finding): Finding {
  const detail = `${f.property}: design is ${f.design}, page is ${f.page}.${f.note ? ` ${f.note}` : ''}`;
  return {
    ...f,
    explanation: f.explanation ?? { title: TITLE[f.category], explanation: detail, likelyCause: CAUSE[f.category] },
    related: f.related.map(explain),
  };
}

export function explainWithTemplates(findings: Finding[]): { findings: Finding[]; summary: string; explainedBy: 'template' } {
  const out = findings.map(explain);
  const counts = new Map<Category, number>();
  for (const f of out) counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
  const parts = [...counts].map(([c, n]) => `${n} ${LABEL[c]}`);
  const summary =
    out.length === 0
      ? 'No differences found.'
      : `${out.length} ${out.length === 1 ? 'difference' : 'differences'} found: ${parts.join(', ')}`;
  return { findings: out, summary, explainedBy: 'template' };
}
