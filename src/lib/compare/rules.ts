import type { Box, Category, DesignElement, Finding, PageElement, Pairs, RGBA, Token } from '@/lib/types';
import { contrastRatio, nearestToken, toHex } from '@/lib/compare/color';
import { normalizeText } from '@/lib/compare/pair';

/** Tolerances (see the plan's global constraints). Colour, font size/weight/family and radius are exact. */
export const TOLERANCE = {
  lineHeight: 0.5,
  letterSpacing: 0.5,
  spacing: 0.5,
  position: 1,
  size: 1,
} as const;

const round2 = (n: number) => Math.round(n * 100) / 100;
const visible = (c: RGBA | undefined): c is RGBA => c !== undefined && c.a > 0;
const sameRgb = (a: RGBA, b: RGBA) => a.r === b.r && a.g === b.g && a.b === b.b;

/**
 * Compare every paired, non-ignored design element with its page element.
 * Returns flat findings (`related: []`), one per category + property per element.
 */
export function compareElements(
  design: DesignElement[],
  page: PageElement[],
  pairs: Pairs,
  tokens: Token[],
): Finding[] {
  const designById = new Map(design.map((d) => [d.id, d]));
  const pageById = new Map(page.map((p) => [p.id, p]));
  const pageOf = (d: DesignElement): PageElement | undefined => {
    const id = pairs.get(d.id);
    return id === undefined ? undefined : pageById.get(id);
  };
  const usable = (d: DesignElement | undefined): d is DesignElement => d !== undefined && !d.ignored && pairs.has(d.id);
  /**
   * True when `d` renders as the same page element as its parent (a button label paired to the
   * button). Their boxes differ by design, so box-based checks must skip it.
   */
  const sharesParent = (d: DesignElement): boolean => {
    const parent = d.parentId === null ? undefined : designById.get(d.parentId);
    return parent !== undefined && pairs.get(parent.id) === pairs.get(d.id);
  };

  const findings: Finding[] = [];
  const add = (
    d: DesignElement,
    p: PageElement,
    category: Category,
    property: string,
    designValue: string | number,
    pageValue: string | number,
    extra: { token?: string; note?: string } = {},
  ) => {
    findings.push({
      id: `${d.id}:${category}:${property}`,
      category,
      figmaNodeId: d.id,
      layerPath: d.path,
      selector: p.selector,
      property,
      design: designValue,
      page: pageValue,
      designBox: d.box,
      pageBox: p.box,
      ...(extra.token !== undefined ? { token: extra.token } : {}),
      ...(extra.note !== undefined ? { note: extra.note } : {}),
      related: [],
    });
  };

  /** Nearest visible fill above `d` in the design (the background its text sits on). */
  const designBackground = (d: DesignElement): RGBA | undefined => {
    for (let id = d.parentId; id !== null; ) {
      const a = designById.get(id);
      if (!a) return undefined;
      if (visible(a.fill)) return a.fill;
      id = a.parentId;
    }
    return undefined;
  };
  /** Nearest visible background at or above `p` on the page. */
  const pageBackground = (p: PageElement): RGBA | undefined => {
    for (let cur: PageElement | undefined = p; cur; cur = cur.parentId === null ? undefined : pageById.get(cur.parentId)) {
      if (visible(cur.background)) return cur.background;
    }
    return undefined;
  };
  const tokenFor = (c: RGBA) => nearestToken(c, tokens)?.name;

  for (const d of design) {
    if (!usable(d)) continue;
    const p = pageOf(d)!;
    const isText = d.text !== undefined;
    const shared = sharesParent(d);

    // color
    if (isText && visible(d.color) && !sameRgb(d.color, p.color)) {
      const dBg = designBackground(d);
      const pBg = pageBackground(p);
      const parts: string[] = [];
      if (dBg) parts.push(`design ${contrastRatio(d.color, dBg).toFixed(1)}:1 against ${toHex(dBg)}`);
      if (pBg) parts.push(`page ${contrastRatio(p.color, pBg).toFixed(1)}:1 against ${toHex(pBg)}`);
      add(d, p, 'color', 'color', toHex(d.color), toHex(p.color), {
        token: tokenFor(d.color),
        ...(parts.length ? { note: `Contrast: ${parts.join(', ')}` } : {}),
      });
    }
    if (!isText && visible(d.fill)) {
      // A transparent page element shows whatever is behind it, so compare against that.
      const bg = pageBackground(p);
      if (!bg || !sameRgb(d.fill, bg)) {
        add(d, p, 'color', 'fill', toHex(d.fill), bg ? toHex(bg) : 'transparent', { token: tokenFor(d.fill) });
      }
    }
    if (visible(d.stroke)) {
      const border = visible(p.border) ? p.border : undefined;
      if (!border || !sameRgb(d.stroke, border)) {
        add(d, p, 'color', 'stroke', toHex(d.stroke), border ? toHex(border) : 'none', { token: tokenFor(d.stroke) });
      }
    }

    // typography
    if (isText && d.font) {
      const df = d.font;
      const pf = p.font;
      if (df.family !== pf.family) add(d, p, 'typography', 'fontFamily', df.family, pf.family);
      if (df.size !== pf.size) add(d, p, 'typography', 'fontSize', df.size, pf.size);
      if (df.weight !== pf.weight) add(d, p, 'typography', 'fontWeight', df.weight, pf.weight);
      if (Math.abs(df.lineHeight - pf.lineHeight) > TOLERANCE.lineHeight) {
        add(d, p, 'typography', 'lineHeight', round2(df.lineHeight), round2(pf.lineHeight));
      }
      if (Math.abs(df.letterSpacing - pf.letterSpacing) > TOLERANCE.letterSpacing) {
        add(d, p, 'typography', 'letterSpacing', round2(df.letterSpacing), round2(pf.letterSpacing));
      }
    }

    // text
    if (isText) {
      const pageTruncated = p.truncated;
      if ((d.truncated ?? false) !== pageTruncated) {
        add(d, p, 'text', 'truncation', d.truncated ? 'truncated' : 'full', pageTruncated ? 'truncated' : 'full');
      } else if (!d.truncated && normalizeText(d.text!) !== normalizeText(p.text ?? '')) {
        add(d, p, 'text', 'text', d.text!, p.text ?? '');
      }
    }

    // size (fixed-size layers only; never for a layer sharing its parent's page element, and never
    // for the root frame: it pairs to the page's outer wrapper, whose height follows the content)
    if (!shared && d.parentId !== null) {
      if (d.fixedWidth && Math.abs(d.box.w - p.box.w) > TOLERANCE.size) {
        add(d, p, 'size', 'width', round2(d.box.w), round2(p.box.w));
      }
      if (d.fixedHeight && Math.abs(d.box.h - p.box.h) > TOLERANCE.size) {
        add(d, p, 'size', 'height', round2(d.box.h), round2(p.box.h));
      }
    }

    // radius
    if (d.radius !== undefined && d.radius !== p.radius) add(d, p, 'radius', 'cornerRadius', d.radius, round2(p.radius));

    // children measured relative to this element: spacing (auto layout) or position (free-form)
    if (d.childIds.length === 0) continue;
    const kids = d.childIds.map((id) => designById.get(id)!);
    const measurable = (k: DesignElement) => usable(k) && !sharesParent(k);

    if (d.layout && !d.layout.spaceBetween) {
      const row = d.layout.direction === 'row';
      // padding: offset of the first child from this element's box, when that child is measurable
      const first = kids[0];
      if (first && measurable(first)) {
        const fp = pageOf(first)!;
        const sides: [string, number, number][] = [
          ['paddingLeft', first.box.x - d.box.x, fp.box.x - p.box.x],
          ['paddingTop', first.box.y - d.box.y, fp.box.y - p.box.y],
        ];
        for (const [prop, dv, pv] of sides) {
          if (Math.abs(dv - pv) > TOLERANCE.spacing) add(d, p, 'spacing', prop, round2(dv), round2(pv));
        }
      }
      // gap: distance between consecutive children on the main axis; first difference only
      const end = (b: Box) => (row ? b.x + b.w : b.y + b.h);
      const start = (b: Box) => (row ? b.x : b.y);
      for (let i = 0; i + 1 < kids.length; i++) {
        const a = kids[i];
        const b = kids[i + 1];
        if (!measurable(a) || !measurable(b)) continue;
        const dGap = start(b.box) - end(a.box);
        const pGap = start(pageOf(b)!.box) - end(pageOf(a)!.box);
        if (Math.abs(dGap - pGap) > TOLERANCE.spacing) {
          add(d, p, 'spacing', 'gap', round2(dGap), round2(pGap));
          break;
        }
      }
    } else if (!d.layout && !isText) {
      for (const k of kids) {
        if (!measurable(k)) continue;
        const kp = pageOf(k)!;
        const dx = k.box.x - d.box.x;
        const dy = k.box.y - d.box.y;
        const px = kp.box.x - p.box.x;
        const py = kp.box.y - p.box.y;
        if (Math.abs(dx - px) > TOLERANCE.position || Math.abs(dy - py) > TOLERANCE.position) {
          add(k, kp, 'position', 'offset', `${round2(dx)},${round2(dy)}`, `${round2(px)},${round2(py)}`);
        }
      }
    }
  }
  return findings;
}
