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
  fontSize: 0.1,
  /** SVG imports: letter positions and guessed parents carry a little rounding from both renderers. */
  inferred: 2,
} as const;

/** Neighbours further apart than this are separate sections, not items with a gap. */
const MAX_GAP = 80;
const WHITE: RGBA = { r: 255, g: 255, b: 255, a: 1 };
const round2 = (n: number) => Math.round(n * 100) / 100;
const visible = (c: RGBA | undefined): c is RGBA => c !== undefined && c.a > 0;
/** `c` painted on `bg`, so 60% black and the grey it looks like compare as equal. */
function flatten(c: RGBA, bg: RGBA | undefined): RGBA {
  if (c.a >= 1 || !bg) return c;
  const mix = (f: number, b: number) => Math.round(f * c.a + b * (1 - c.a));
  return { r: mix(c.r, bg.r), g: mix(c.g, bg.g), b: mix(c.b, bg.b), a: 1 };
}
/** Exact for solid colours. Blending rounds, so allow 2 levels per channel when either side was translucent. */
function sameColor(a: RGBA, aBg: RGBA | undefined, b: RGBA, bBg: RGBA | undefined): boolean {
  if (a.a >= 1 && b.a >= 1) return sameRgb(a, b);
  const x = flatten(a, aBg);
  const y = flatten(b, bBg);
  return [x.r - y.r, x.g - y.g, x.b - y.b].every((d) => Math.abs(d) <= 2);
}
/** Rounded as far as the box allows. 999px, 9999px and 50% all draw the same pill. */
const isPill = (radius: number, b: Box) => radius > 0 && radius >= Math.min(b.w, b.h) / 2 - 0.5;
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
    return WHITE; // what a browser paints when nothing sets a background
  };
  const tokenFor = (c: RGBA) => nearestToken(c, tokens)?.name;

  for (const d of design) {
    if (!usable(d)) continue;
    const p = pageOf(d)!;
    const isText = d.text !== undefined;
    const shared = sharesParent(d);

    // color
    const dBg = designBackground(d);
    const pBg = pageBackground(p);
    if (isText && visible(d.color) && !sameColor(d.color, dBg, p.color, pBg)) {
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
      const above = p.parentId === null ? undefined : pageById.get(p.parentId);
      const parentBg = above ? pageBackground(above) : WHITE;
      if (!bg || !sameColor(d.fill, dBg, bg, parentBg)) {
        add(d, p, 'color', 'fill', toHex(d.fill), bg ? toHex(bg) : 'transparent', { token: tokenFor(d.fill) });
      }
    }
    if (visible(d.stroke)) {
      const border = visible(p.border) ? p.border : undefined;
      if (!border || !sameColor(d.stroke, d.fill ?? dBg, border, pBg)) {
        add(d, p, 'color', 'stroke', toHex(d.stroke), border ? toHex(border) : 'none', { token: tokenFor(d.stroke) });
      }
    }

    // typography
    if (isText && d.font) {
      const df = d.font;
      const pf = p.font;
      if (df.family.toLowerCase() !== pf.family.toLowerCase()) add(d, p, 'typography', 'fontFamily', df.family, pf.family);
      if (Math.abs(df.size - pf.size) > TOLERANCE.fontSize) add(d, p, 'typography', 'fontSize', round2(df.size), round2(pf.size));
      if (df.weight !== undefined && df.weight !== pf.weight) add(d, p, 'typography', 'fontWeight', df.weight, pf.weight);
      if (df.lineHeight !== undefined && Math.abs(df.lineHeight - pf.lineHeight) > TOLERANCE.lineHeight) {
        add(d, p, 'typography', 'lineHeight', round2(df.lineHeight), round2(pf.lineHeight));
      }
      if (df.letterSpacing !== undefined && Math.abs(df.letterSpacing - pf.letterSpacing) > TOLERANCE.letterSpacing) {
        add(d, p, 'typography', 'letterSpacing', round2(df.letterSpacing), round2(pf.letterSpacing));
      }
    }

    // text
    if (isText) {
      const pageTruncated = p.truncated;
      if ((d.truncated ?? false) !== pageTruncated) {
        add(d, p, 'text', 'truncation', d.truncated ? 'truncated' : 'full', pageTruncated ? 'truncated' : 'full');
      } else if (!d.truncated && normalizeText(d.text!) !== normalizeText(p.fullText ?? p.text ?? '')) {
        add(d, p, 'text', 'text', d.text!, p.fullText ?? p.text ?? '');
      }
    }

    // size (fixed-size layers only; never for a layer sharing its parent's page element, and never
    // for the root frame: it pairs to the page's outer wrapper, whose height follows the content)
    const sizeTolerance = d.inferred ? TOLERANCE.inferred : TOLERANCE.size;
    if (!shared && d.parentId !== null) {
      if (d.fixedWidth && Math.abs(d.box.w - p.box.w) > sizeTolerance) {
        add(d, p, 'size', 'width', round2(d.box.w), round2(p.box.w));
      }
      if (d.fixedHeight && Math.abs(d.box.h - p.box.h) > sizeTolerance) {
        add(d, p, 'size', 'height', round2(d.box.h), round2(p.box.h));
      }
    }

    // radius
    if (d.radius !== undefined && d.radius !== p.radius && !(isPill(d.radius, d.box) && isPill(p.radius, p.box))) add(d, p, 'radius', 'cornerRadius', d.radius, round2(p.radius));

    // children measured relative to this element: spacing (auto layout) or position (free-form)
    if (d.childIds.length === 0) continue;
    const kids = d.childIds.map((id) => designById.get(id)!).filter((k) => !k.absolute);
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
      for (let i = 0; !d.layout.wrap && i + 1 < kids.length; i++) {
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
      // SVG imports have no auto layout, so one taller section moves everything under it. Report each
      // distinct shift once, on the first layer that shows it.
      const knownX = [0];
      const knownY = [0];
      // A wrong gap in a stack adds up: 4px, then 8px, then 12px. Same extra step, same cause.
      const knownStep = [0];
      let previousY = 0;
      const order = d.inferred ? [...kids].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x) : kids;
      for (const k of order) {
        if (!measurable(k)) continue;
        const kp = pageOf(k)!;
        if (k.ink && !kp.ink) continue;
        const from = k.ink ? { x: k.ink.x, y: k.ink.baseline } : k.box;
        const at = k.ink ? { x: kp.ink!.x, y: kp.ink!.baseline } : kp.box;
        const dx = from.x - d.box.x;
        const dy = from.y - d.box.y;
        const px = at.x - p.box.x;
        const py = at.y - p.box.y;
        const off = (delta: number, known: number[], tol: number) => {
          if (!known.every((s) => Math.abs(delta - s) > tol)) return false;
          if (d.inferred) known.push(delta);
          return true;
        };
        const tol = k.ink ? TOLERANCE.inferred : TOLERANCE.position;
        const movedX = off(px - dx, knownX, tol);
        const step = py - dy - previousY;
        previousY = py - dy;
        const sameStep = d.inferred && knownStep.some((s) => Math.abs(step - s) <= tol);
        if (d.inferred) knownStep.push(step);
        const movedY = off(py - dy, knownY, tol) && !sameStep;
        if (movedX || movedY) {
          add(k, kp, 'position', 'offset', `${round2(dx)},${round2(dy)}`, `${round2(px)},${round2(py)}`);
        }
      }
      // Boxes that stretch to fill a row hide a wrong gap: they barely move. So measure the space
      // between neighbours in the same row or column as well.
      const blocks = d.inferred ? order.filter((k) => !k.ink && measurable(k)) : [];
      for (const [along, size, across] of [['x', 'w', 'y'], ['y', 'h', 'x']] as const) {
        const line = [...blocks].sort((a, b) => a.box[across] - b.box[across] || a.box[along] - b.box[along]);
        for (let i = 1; i < line.length; i++) {
          const [a, b] = [line[i - 1], line[i]];
          const [pa, pb] = [pageOf(a)!, pageOf(b)!];
          const aligned = Math.abs(a.box[across] - b.box[across]) <= 1 && Math.abs(pa.box[across] - pb.box[across]) <= 1;
          const dGap = b.box[along] - a.box[along] - a.box[size];
          const pGap = pb.box[along] - pa.box[along] - pa.box[size];
          if (!aligned || dGap < 0 || pGap < 0 || dGap > MAX_GAP) continue;
          if (Math.abs(dGap - pGap) > TOLERANCE.spacing) {
            add(b, pb, 'spacing', 'gapBefore', round2(dGap), round2(pGap));
            break;
          }
        }
      }
    }
  }
  return findings;
}
