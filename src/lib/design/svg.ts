import type { Box, DesignElement, DesignSource, RGBA } from '@/lib/types';
import { UserFacingError } from '@/lib/user-error';

/** The few DOM members used here, so the browser's DOMParser and a test parser both fit. */
export interface XmlNode {
  nodeType: number;
  nodeName: string;
  textContent: string | null;
  childNodes: ArrayLike<XmlNode>;
  getAttribute?(name: string): string | null;
}

export type MeasureText = (text: string, font: { family: string; size: number; weight?: number }) => number;

const NAMED: Record<string, string> = {
  white: '#ffffff', black: '#000000', red: '#ff0000', lime: '#00ff00', blue: '#0000ff', yellow: '#ffff00',
  cyan: '#00ffff', aqua: '#00ffff', magenta: '#ff00ff', fuchsia: '#ff00ff', gray: '#808080', grey: '#808080',
  green: '#008000', maroon: '#800000', navy: '#000080', olive: '#808000', purple: '#800080', silver: '#c0c0c0', teal: '#008080',
};
const SKIP = new Set(['defs', 'mask', 'clipPath', 'filter', 'pattern', 'style', 'title', 'desc', 'linearGradient', 'radialGradient']);
const WEIGHTS: Record<string, number> = { normal: 400, bold: 700 };
const MAX_ELEMENTS = 6000;

export function parseColor(value: string | null | undefined, opacity = 1): RGBA | undefined {
  if (!value) return undefined;
  const hex = (NAMED[value.trim().toLowerCase()] ?? value.trim()).replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, '#$1$1$2$2$3$3');
  const m = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return undefined; // gradients and image patterns have no single colour
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16), a: opacity };
}

/** Figma writes non-ASCII layer names as raw UTF-8 bytes ("Â·" for "·") and numbers repeated ones ("Label_2"). */
export function layerName(id: string): string {
  let name = id;
  if (/[\u0080-\u00ff]/.test(id) && !/[^\u0000-\u00ff]/.test(id)) {
    try {
      name = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(id, (c) => c.charCodeAt(0)));
    } catch {
      // not UTF-8 bytes after all: keep it as written
    }
  }
  return name.replace(/_\d+$/, '');
}

/** x/y shift of a `translate(...)`, or null for anything that rotates, scales or skews. */
function translation(t: string | null | undefined): { x: number; y: number } | null {
  if (!t) return { x: 0, y: 0 };
  const m = t.trim().match(/^translate\(\s*(-?[\d.e-]+)(?:[\s,]+(-?[\d.e-]+))?\s*\)$/i);
  return m ? { x: Number(m[1]), y: Number(m[2] ?? 0) } : null;
}

const contains = (outer: Box, inner: { x: number; y: number }) =>
  inner.x >= outer.x - 1 && inner.x <= outer.x + outer.w + 1 && inner.y >= outer.y - 1 && inner.y <= outer.y + outer.h + 1;

/**
 * Turns a frame exported from Figma as SVG into design elements.
 *
 * An SVG keeps text, fonts, colours, radii and positions but not auto layout, so parents are worked
 * out from geometry: each layer belongs to the smallest rectangle around it. What the file doesn't
 * say (the weight of variable fonts, the line height of one-line text) stays undefined and is not compared.
 */
export function designFromSvg(svg: XmlNode, fileName: string, measure?: MeasureText): DesignSource {
  const attr = (n: XmlNode, name: string) => n.getAttribute?.(name) ?? null;
  const num = (n: XmlNode, name: string, fallback = 0) => {
    const v = parseFloat(attr(n, name) ?? '');
    return Number.isFinite(v) ? v : fallback;
  };
  const kids = (n: XmlNode) => Array.from(n.childNodes).filter((c) => c.nodeType === 1);

  if (svg.nodeName !== 'svg') throw new UserFacingError(`${fileName} is not an SVG file.`);
  const view = (attr(svg, 'viewBox') ?? '').split(/[\s,]+/).map(Number);
  const width = num(svg, 'width', view[2]);
  const height = num(svg, 'height', view[3]);
  if (!(width > 0) || !(height > 0)) throw new UserFacingError(`${fileName} has no size. Export the whole frame from Figma as SVG.`);

  const name = layerName(attr(kids(svg)[0] ?? svg, 'id') ?? '') || fileName.replace(/\.svg$/i, '');
  const base = { ignored: false, inferred: true, childIds: [] as string[], parentId: null as string | null };
  const root: DesignElement = {
    ...base, id: 'root', name, path: name, type: 'FRAME', box: { x: 0, y: 0, w: width, h: height }, fixedWidth: true, fixedHeight: true,
  };
  const boxes: DesignElement[] = [root];
  const texts: DesignElement[] = [];
  let outlined = 0;
  let lastGeometry = '';

  const readText = (n: XmlNode, path: string[], alpha: number, dx: number, dy: number) => {
    const size = num(n, 'font-size', 16);
    const lines: { text: string; x: number; y: number }[] = [];
    for (const span of kids(n).filter((c) => c.nodeName === 'tspan')) {
      const line = { text: span.textContent ?? '', x: num(span, 'x') + dx, y: num(span, 'y') + dy };
      const last = lines.at(-1);
      if (last && Math.abs(last.y - line.y) < 0.5) last.text += line.text;
      else lines.push(line);
    }
    const text = lines.map((l) => l.text).join('').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const family = (attr(n, 'font-family') ?? '').split(',')[0].replace(/["']/g, '').trim();
    const rawWeight = attr(n, 'font-weight');
    const weight = rawWeight ? (WEIGHTS[rawWeight] ?? (Number(rawWeight) || undefined)) : undefined;
    const spacing = attr(n, 'letter-spacing') ?? '0';
    const letterSpacing = spacing.endsWith('em') ? parseFloat(spacing) * size : parseFloat(spacing) || 0;
    const lineHeight = lines.length > 1 ? lines[1].y - lines[0].y : undefined;
    const lineBox = lineHeight ?? size * 1.2;
    const widthOf = (t: string) => (measure?.(t.trim(), { family, size, weight }) ?? t.trim().length * size * 0.52) + t.trim().length * letterSpacing;
    const x = Math.min(...lines.map((l) => l.x));
    const label = layerName(attr(n, 'id') ?? '') || text.slice(0, 40);
    texts.push({
      ...base,
      childIds: [],
      id: `text-${texts.length}`,
      name: label,
      path: [...path, label].join(' › '),
      type: 'TEXT',
      box: { x, y: lines[0].y - (lineBox + size * 0.7) / 2, w: Math.max(...lines.map((l) => l.x - x + widthOf(l.text))), h: lineBox * lines.length },
      text,
      font: { family, size, weight, lineHeight, letterSpacing },
      color: parseColor(attr(n, 'fill'), num(n, 'fill-opacity', 1) * alpha),
      ink: { x, baseline: lines[0].y },
      fixedWidth: false,
      fixedHeight: false,
    });
  };

  const walk = (n: XmlNode, path: string[], groupName: string | null, alphaIn: number, dx: number, dy: number, depth: number) => {
    if (SKIP.has(n.nodeName) || depth > 200) return;
    const move = translation(attr(n, 'transform'));
    if (!move) return; // rotated or scaled artwork
    const [x0, y0] = [dx + move.x, dy + move.y];
    const alpha = alphaIn * num(n, 'opacity', 1);
    const ownId = attr(n, 'id');
    if (n.nodeName === 'g' || n.nodeName === 'svg') {
      const label = ownId ? layerName(ownId) : null;
      const inner = label ? [...path, label] : path;
      kids(n).forEach((c, i) => walk(c, inner, i === 0 ? (label ?? groupName) : null, alpha, x0, y0, depth + 1));
    } else if (n.nodeName === 'text') {
      readText(n, path, alpha, x0, y0);
    } else if (n.nodeName === 'path') {
      outlined++;
    } else if (n.nodeName === 'rect') {
      const stroke = parseColor(attr(n, 'stroke'), num(n, 'stroke-opacity', 1) * alpha);
      // SVG draws strokes centred on the edge, so Figma shrinks the rectangle by half the stroke.
      const half = stroke ? num(n, 'stroke-width', 1) / 2 : 0;
      const box = { x: num(n, 'x') + x0 - half, y: num(n, 'y') + y0 - half, w: num(n, 'width') + 2 * half, h: num(n, 'height') + 2 * half };
      const fill = parseColor(attr(n, 'fill'), num(n, 'fill-opacity', 1) * alpha);
      const rx = num(n, 'rx');
      if (box.w >= width - 1 && box.h >= height - 1 && boxes.length === 1 && texts.length === 0) {
        if (fill) root.fill = fill;
        return;
      }
      // Figma draws a layer with a fill and a border as two rectangles with the same geometry.
      const geometry = ['x', 'y', 'width', 'height', 'rx'].map((a) => num(n, a)).join();
      const twin = boxes.at(-1)!;
      if (stroke && !fill && geometry === lastGeometry && twin !== root && !twin.stroke) {
        Object.assign(twin, { box, stroke, radius: rx > 0 ? rx + half : 0 });
        return;
      }
      lastGeometry = geometry;
      // The first rectangle in a group is that group's own background.
      const label = ownId ? layerName(ownId) : (groupName ?? 'Rectangle');
      boxes.push({
        ...base,
        childIds: [],
        id: `box-${boxes.length}`,
        name: label,
        path: (ownId || !groupName ? [...path, label] : path).join(' › '),
        type: 'FRAME',
        box,
        ...(fill ? { fill } : {}),
        ...(stroke ? { stroke } : {}),
        radius: rx > 0 ? rx + half : 0,
        fixedWidth: true,
        fixedHeight: true,
      });
    }
    if (boxes.length + texts.length > MAX_ELEMENTS) {
      throw new UserFacingError(`${fileName} has too many layers. Export one screen at a time.`);
    }
  };
  for (const c of kids(svg)) walk(c, [], null, 1, 0, 0, 0);

  if (texts.length === 0 && outlined > 0) {
    throw new UserFacingError(
      `${fileName} has its text drawn as shapes, so there are no words, fonts or sizes to compare. ` +
        'In Figma’s export panel open the “…” menu next to SVG, untick “Outline text”, then export again.',
    );
  }

  const area = (b: Box) => b.w * b.h;
  const attach = (el: DesignElement, at: { x: number; y: number }, fits: (b: DesignElement) => boolean) => {
    let parent = root;
    for (const b of boxes) if (b !== el && fits(b) && contains(b.box, at) && area(b.box) < area(parent.box)) parent = b;
    el.parentId = parent.id;
    parent.childIds.push(el.id);
  };
  for (const b of boxes.slice(1)) {
    const far = { x: b.box.x + b.box.w, y: b.box.y + b.box.h };
    attach(b, b.box, (o) => contains(o.box, far) && area(o.box) > area(b.box));
  }
  for (const t of texts) attach(t, { x: t.ink!.x, y: t.ink!.baseline }, () => true);

  // Parents before children, as the Figma API order is.
  const byId = new Map([...boxes, ...texts].map((e) => [e.id, e]));
  const elements: DesignElement[] = [];
  const queue = [root];
  for (let e = queue.shift(); e; e = queue.shift()) {
    elements.push(e);
    queue.push(...e.childIds.map((id) => byId.get(id)!));
  }
  return { name, origin: 'svg', frame: { width, height }, elements, tokens: [] };
}
