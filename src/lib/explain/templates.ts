import type { Category, Finding, Token } from '@/lib/types';
import { toHex } from '@/lib/compare/color';

type Explanation = NonNullable<Finding['explanation']>;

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

const WEIGHT: Record<number, string> = {
  100: 'thin', 200: 'extra light', 300: 'light', 400: 'regular', 500: 'medium', 600: 'semibold', 700: 'bold', 800: 'extra bold', 900: 'black',
};

/** WCAG 2.x AA minimum contrast for normal-size text. */
const AA_TEXT = 4.5;
/** Spacing scale used for the "which value looks intended" hint. */
const GRID = 4;

/** 106.46875 → "106.5", 24 → "24". */
function px(n: number): string {
  return String(Math.round(n * 10) / 10);
}
function num(v: string | number): number | undefined {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
}
function layerName(f: Finding): string {
  const parts = f.layerPath.split(' › ');
  return parts[parts.length - 1] || f.layerPath;
}
/** "(22.5px wider)", "(1px smaller)" from page minus design, or '' when not numeric. */
function delta(design: number, page: number, more: string, less: string): string {
  const d = page - design;
  if (d === 0) return '';
  return ` (${px(Math.abs(d))}px ${d > 0 ? more : less} on the page)`;
}
function weightName(w: string | number): string {
  const n = num(w);
  return n !== undefined && WEIGHT[n] ? `${n} (${WEIGHT[n]})` : String(w);
}

function exactToken(hex: string, tokens: Token[]): string | undefined {
  const h = hex.toUpperCase();
  return tokens.find((t) => t.kind === 'color' && t.color && toHex(t.color).toUpperCase() === h)?.name;
}

/** Which side, if either, uses a design token exactly. Falls back to the nearest-token hint from the rules. */
function tokenSentence(f: Finding, tokens: Token[]): string {
  const dTok = exactToken(String(f.design), tokens);
  const pTok = exactToken(String(f.page), tokens);
  if (dTok && pTok) return ` The design uses ${dTok} and the page uses ${pTok}, so a different token was picked on one side.`;
  if (pTok) return ` The page matches the ${pTok} token exactly. The design is close to it but not equal, which often means a detached or hand-typed colour in Figma.`;
  if (dTok) return ` The design uses the ${dTok} token. The page colour isn't a design token, so it was likely typed by hand.`;
  if (f.token) return ` The nearest design token is ${f.token}.`;
  return '';
}

function contrastSentence(note: string | undefined): string {
  if (!note) return '';
  const ratio = (side: string) => {
    const m = note.match(new RegExp(`${side} ([\\d.]+):1`));
    return m ? Number(m[1]) : undefined;
  };
  const d = ratio('design');
  const p = ratio('page');
  const low: string[] = [];
  if (d !== undefined && d < AA_TEXT) low.push(`the design (${d}:1)`);
  if (p !== undefined && p < AA_TEXT) low.push(`the page (${p}:1)`);
  const base = ` ${note.replace(/^Contrast: /, 'Contrast is ')}.`;
  if (low.length === 0) return base;
  return `${base} ${capitalise(low.join(' and '))} ${low.length === 1 ? 'is' : 'are'} below the ${AA_TEXT}:1 WCAG AA minimum for body text.`;
}
function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Hint for spacing: if exactly one value is on the 4px scale, that one is more likely intended. */
function gridHint(design: number, page: number): string {
  const on = (n: number) => n % GRID === 0;
  if (on(design) === on(page)) return '';
  const [good, bad] = on(design) ? [design, page] : [page, design];
  return ` ${px(good)}px is on the ${GRID}px spacing scale and ${px(bad)}px isn't, so ${px(bad)}px is more likely the mistake.`;
}

function foldedSentence(f: Finding): string {
  const n = f.related.length;
  if (n === 0) return '';
  return ` ${n} smaller size ${n === 1 ? 'difference' : 'differences'} inside it ${n === 1 ? 'follows' : 'follow'} from this one and ${n === 1 ? 'is' : 'are'} grouped under it.`;
}

/** Plain-language explanation for one finding, or undefined to use the generic category text. */
function specific(f: Finding, tokens: Token[]): Explanation | undefined {
  const name = `“${layerName(f)}”`;
  const d = num(f.design);
  const p = num(f.page);
  const bothNum = d !== undefined && p !== undefined;

  switch (f.property) {
    case 'truncation': {
      const designCut = f.design === 'truncated';
      return {
        title: designCut ? 'Text is cut off in the design only' : 'Text is cut off on the page only',
        explanation: designCut
          ? `In the design, ${name} is cut off with an ellipsis (…). On the page the full text shows.`
          : `On the page, ${name} is cut off with an ellipsis (…). In the design the full text shows.`,
        likelyCause: designCut
          ? 'The Figma text box has a fixed width that is too narrow for the words, so Figma truncates it. The page lets the text take the width it needs.'
          : 'The page gives the text less room than the design (a fixed or max width, or overflow: hidden with text-overflow: ellipsis).',
      };
    }
    case 'text':
      return {
        title: 'Words differ',
        explanation: `${name} reads “${f.design}” in the design and “${f.page}” on the page.`,
        likelyCause: 'The copy was changed in one place and not the other.',
      };
    case 'width':
    case 'height': {
      if (!bothNum) return undefined;
      const wide = f.property === 'width';
      return {
        title: `${wide ? 'Width' : 'Height'} differs (${px(d)}px → ${px(p)}px)`,
        explanation: `${name} is ${px(d)}px ${wide ? 'wide' : 'tall'} in the design and ${px(p)}px on the page${delta(d, p, wide ? 'wider' : 'taller', wide ? 'narrower' : 'shorter')}.${foldedSentence(f)}`,
        likelyCause: `The design gives this layer a fixed ${f.property}. The page sizes it another way: from its content, a flex or grid share, or a different ${wide ? 'max-width' : 'height'}.`,
      };
    }
    case 'fill':
    case 'color':
    case 'stroke': {
      const what = f.property === 'color' ? 'text colour' : f.property === 'fill' ? 'background colour' : 'border colour';
      return {
        title: `${capitalise(what)} differs`,
        explanation: `The ${what} of ${name} is ${f.design} in the design and ${f.page} on the page.${tokenSentence(f, tokens)}${contrastSentence(f.note)}`,
        likelyCause: 'A colour was typed by hand on one side instead of using the shared token, or a different token was picked.',
      };
    }
    case 'fontSize':
      if (!bothNum) return undefined;
      return {
        title: `Font size differs (${px(d)}px → ${px(p)}px)`,
        explanation: `${name} is set at ${px(d)}px in the design and ${px(p)}px on the page${delta(d, p, 'larger', 'smaller')}.`,
        likelyCause: 'The text style was overridden on one side, or the page uses a different type token.',
      };
    case 'fontWeight':
      return {
        title: `Font weight differs (${f.design} → ${f.page})`,
        explanation: `${name} is ${weightName(f.design)} in the design and ${weightName(f.page)} on the page.`,
        likelyCause: 'The weight was overridden on one side, or the font file for that weight isn’t loaded and the browser picked the nearest one.',
      };
    case 'fontFamily':
      return {
        title: 'Font differs',
        explanation: `${name} uses ${f.design} in the design and ${f.page} on the page.`,
        likelyCause: 'The page font isn’t loaded or isn’t set on this element, so the browser falls back to another font.',
      };
    case 'lineHeight':
    case 'letterSpacing': {
      if (!bothNum) return undefined;
      const label = f.property === 'lineHeight' ? 'Line height' : 'Letter spacing';
      return {
        title: `${label} differs (${px(d)}px → ${px(p)}px)`,
        explanation: `${label} on ${name} is ${px(d)}px in the design and ${px(p)}px on the page.`,
        likelyCause: `The ${label.toLowerCase()} was set by hand on one side, or a unit was converted differently (Figma uses px or %, CSS often uses unitless or em).`,
      };
    }
    case 'gap':
    case 'gapBefore':
      if (!bothNum) return undefined;
      return {
        title: `Gap differs (${px(d)}px → ${px(p)}px)`,
        explanation: `The space ${f.property === 'gap' ? 'between items in' : 'before'} ${name} is ${px(d)}px in the design and ${px(p)}px on the page.${gridHint(d, p)}`,
        likelyCause: 'The auto-layout spacing in Figma and the CSS gap (or margins) were set to different values.',
      };
    case 'paddingLeft':
    case 'paddingTop': {
      if (!bothNum) return undefined;
      const side = f.property === 'paddingLeft' ? 'left' : 'top';
      return {
        title: `${capitalise(side)} padding differs (${px(d)}px → ${px(p)}px)`,
        explanation: `The ${side} padding of ${name} is ${px(d)}px in the design and ${px(p)}px on the page.${gridHint(d, p)}`,
        likelyCause: 'The padding in Figma and in CSS were set to different values.',
      };
    }
    case 'cornerRadius':
      if (!bothNum) return undefined;
      return {
        title: `Corner radius differs (${px(d)}px → ${px(p)}px)`,
        explanation: `The corners of ${name} are rounded ${px(d)}px in the design and ${px(p)}px on the page.`,
        likelyCause: 'The border-radius was set to a different value, or the page uses a different radius token.',
      };
    case 'offset': {
      const [dx, dy] = String(f.design).split(',').map(Number);
      const [qx, qy] = String(f.page).split(',').map(Number);
      if (![dx, dy, qx, qy].every(Number.isFinite)) return undefined;
      const moves: string[] = [];
      if (qx !== dx) moves.push(`${px(Math.abs(qx - dx))}px ${qx > dx ? 'right' : 'left'}`);
      if (qy !== dy) moves.push(`${px(Math.abs(qy - dy))}px ${qy > dy ? 'lower' : 'higher'}`);
      return {
        title: 'Position differs',
        explanation: `Inside its parent, ${name} sits at x ${px(dx)}, y ${px(dy)} in the design and x ${px(qx)}, y ${px(qy)} on the page${moves.length ? `, so it is ${moves.join(' and ')} on the page` : ''}.`,
        likelyCause: 'The layer is placed by hand in Figma (no auto layout), and the page positions it with different top/left values.',
      };
    }
    default:
      return undefined;
  }
}

function explain(f: Finding, tokens: Token[]): Finding {
  const generic = (): Explanation => ({
    title: TITLE[f.category],
    explanation: `${f.property}: design is ${f.design}, page is ${f.page}.${f.note ? ` ${f.note}` : ''}`,
    likelyCause: CAUSE[f.category],
  });
  return {
    ...f,
    explanation: f.explanation ?? specific(f, tokens) ?? generic(),
    related: f.related.map((r) => explain(r, tokens)),
  };
}

export function explainWithTemplates(
  findings: Finding[],
  tokens: Token[] = [],
): { findings: Finding[]; summary: string; explainedBy: 'template' } {
  const out = findings.map((f) => explain(f, tokens));
  const counts = new Map<Category, number>();
  for (const f of out) counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
  const parts = [...counts].map(([c, n]) => `${n} ${LABEL[c]}`);
  const summary =
    out.length === 0
      ? 'No differences found.'
      : `${out.length} ${out.length === 1 ? 'difference' : 'differences'} found: ${parts.join(', ')}`;
  return { findings: out, summary, explainedBy: 'template' };
}
