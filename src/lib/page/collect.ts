import type { PageElement } from '@/lib/types';

/** First family of a computed font-family list, with next/font renaming undone. */
export function normalizeFamily(list: string): string {
  let f = list.split(',')[0].trim().replace(/^["']|["']$/g, '');
  if (f.startsWith('__')) {
    f = f.replace(/^_+/, '').replace(/_Fallback/g, '').replace(/_[0-9a-f]+$/i, '').replace(/_/g, ' ');
  }
  return f;
}

/**
 * Runs inside the browser via page.evaluate. Must be self-contained: the only
 * outside dependency is normalizeFamily, which capture.ts injects as an argument
 * so there is a single implementation.
 */
export function collectElements(normalize: (list: string) => string): PageElement[] {
  const transparent = { r: 0, g: 0, b: 0, a: 0 };
  // Any other CSS colour (oklch(), lab(), color(srgb …), as Tailwind v4 emits) is normalised to
  // sRGB by painting it on a 1×1 canvas and reading the pixel back.
  let ctx: CanvasRenderingContext2D | null | undefined;
  const cache = new Map<string, { r: number; g: number; b: number; a: number }>();
  const viaCanvas = (s: string) => {
    if (ctx === undefined) {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    }
    if (!ctx || !CSS.supports('color', s)) return transparent;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = s;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a8] = ctx.getImageData(0, 0, 1, 1).data;
    if (a8 === 0) return transparent;
    return { r, g, b, a: Math.round((a8 / 255) * 100) / 100 };
  };
  const parseColor = (s: string) => {
    const m = s.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
      if (p.length >= 3 && p.every((n) => !Number.isNaN(n))) {
        return { r: Math.round(p[0]), g: Math.round(p[1]), b: Math.round(p[2]), a: p.length > 3 ? p[3] : 1 };
      }
    }
    let c = cache.get(s);
    if (!c) {
      c = viaCanvas(s);
      cache.set(s, c);
    }
    return c;
  };
  const selectorOf = (el: Element) => {
    const parts: string[] = [];
    for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) {
      const tag = n.tagName.toLowerCase();
      const same = n.parentElement ? Array.from(n.parentElement.children).filter((c) => c.tagName === n!.tagName) : [n];
      parts.unshift(`${tag}:nth-of-type(${same.indexOf(n) + 1})`);
    }
    return parts.join(' > ');
  };

  const out: PageElement[] = [];
  const sx = window.scrollX;
  const sy = window.scrollY;

  const walk = (el: Element, parent: PageElement | null) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = el.getBoundingClientRect();
    let current = parent;
    if (r.width > 0 && r.height > 0) {
      const size = parseFloat(cs.fontSize);
      const lh = parseFloat(cs.lineHeight);
      const ls = parseFloat(cs.letterSpacing);
      const text = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? '')
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      const bw = parseFloat(cs.borderTopWidth);
      const pe: PageElement = {
        id: String(out.length),
        selector: selectorOf(el),
        tag: el.tagName.toLowerCase(),
        parentId: parent ? parent.id : null,
        childIds: [],
        box: { x: r.left + sx, y: r.top + sy, w: r.width, h: r.height },
        text: text || undefined,
        font: {
          family: normalize(cs.fontFamily),
          size,
          weight: parseInt(cs.fontWeight, 10),
          lineHeight: Number.isNaN(lh) ? size * 1.2 : lh,
          letterSpacing: Number.isNaN(ls) ? 0 : ls,
        },
        color: parseColor(cs.color),
        background: parseColor(cs.backgroundColor),
        border: bw > 0 ? parseColor(cs.borderTopColor) : undefined,
        radius: parseFloat(cs.borderTopLeftRadius) || 0,
        truncated: el.scrollWidth > el.clientWidth && cs.textOverflow === 'ellipsis',
      };
      out.push(pe);
      if (parent) parent.childIds.push(pe.id);
      current = pe;
    }
    for (const child of Array.from(el.children)) walk(child, current);
  };

  walk(document.body, null);
  return out;
}
