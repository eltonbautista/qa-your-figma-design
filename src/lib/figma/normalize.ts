import { UserFacingError } from '@/lib/user-error';
import type { Box, DesignElement, Font, RGBA, Token } from '@/lib/types';

export const MAINIT_IGNORE = ['Hero Illustration', 'Art/*', 'Banig Divider', 'Sun Mark'];

/* eslint-disable @typescript-eslint/no-explicit-any */
type FNode = any;

export function matchesIgnore(name: string, patterns: string[]): boolean {
  return patterns.some((p) => (p.endsWith('*') ? name.startsWith(p.slice(0, -1)) : name === p));
}

function solid(paints: FNode[] | undefined): RGBA | undefined {
  // Figma lists paints bottom to top. Only the top one is seen (unless it is translucent), and a
  // gradient or image on top has no single colour to compare.
  const p = paints?.filter((x) => x.visible !== false && (x.opacity ?? 1) > 0).at(-1);
  if (!p || p.type !== 'SOLID') return undefined;
  const c = p.color;
  return {
    r: Math.round(c.r * 255),
    g: Math.round(c.g * 255),
    b: Math.round(c.b * 255),
    a: (c.a ?? 1) * (p.opacity ?? 1),
  };
}

function fontOf(s: FNode): Font {
  return {
    family: s.fontFamily,
    size: s.fontSize,
    weight: s.fontWeight,
    lineHeight: s.lineHeightPx,
    letterSpacing: s.letterSpacing ?? 0,
  };
}

/**
 * Figma shares an auto-layout parent's free space equally between its FILL children on the main
 * axis. A FILL child whose size disagrees with the size most of its FILL siblings share was sized
 * by hand (stale geometry), so treat it as fixed. With no clear majority nothing is changed.
 */
function markHandSizedFill(elements: DesignElement[], fillW: Set<string>, fillH: Set<string>): void {
  const byId = new Map(elements.map((e) => [e.id, e]));
  for (const parent of elements) {
    if (!parent.layout) continue;
    const row = parent.layout.direction === 'row';
    const fills = row ? fillW : fillH;
    const kids = parent.childIds.map((id) => byId.get(id)!).filter((k) => fills.has(k.id));
    if (kids.length < 3) continue;
    const sizeOf = (k: DesignElement) => Math.round((row ? k.box.w : k.box.h) * 100) / 100;
    const counts = new Map<number, number>();
    for (const k of kids) counts.set(sizeOf(k), (counts.get(sizeOf(k)) ?? 0) + 1);
    const [majority, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (n * 2 <= kids.length) continue;
    for (const k of kids) {
      if (sizeOf(k) === majority) continue;
      if (row) k.fixedWidth = true;
      else k.fixedHeight = true;
    }
  }
}

export function normalizeFigma(
  raw: unknown,
  nodeId: string,
  ignore: string[],
): { frame: { width: number; height: number }; elements: DesignElement[]; tokens: Token[] } {
  const entry = (raw as any)?.nodes?.[nodeId];
  if (!entry?.document) throw new Error(`Node ${nodeId} not found in Figma response`);
  const styles: Record<string, { name: string }> = entry.styles ?? {};
  const root: FNode = entry.document;
  const fb = root.absoluteBoundingBox;
  if (!fb) throw new UserFacingError('That link points to a Figma page, not a frame. Select a frame and copy its link.');
  const frame = { width: fb.width, height: fb.height };
  const elements: DesignElement[] = [];
  const tokens: Token[] = [];
  const seen = new Set<string>();
  const fillW = new Set<string>();
  const fillH = new Set<string>();

  const walk = (n: FNode, parentId: string | null, parentPath: string, parentIgnored: boolean): void => {
    const path = parentPath ? `${parentPath} › ${n.name}` : n.name;
    const ignored = parentIgnored || matchesIgnore(n.name, ignore);
    const b = n.absoluteBoundingBox;
    const box: Box = b
      ? { x: b.x - fb.x, y: b.y - fb.y, w: b.width, h: b.height }
      : { x: 0, y: 0, w: 0, h: 0 };
    const visibleChildren: FNode[] = (n.children ?? []).filter((c: FNode) => c.visible !== false);
    const isText = n.type === 'TEXT';
    const paint = solid(n.fills);
    if (n.layoutSizingHorizontal === 'FILL') fillW.add(n.id);
    if (n.layoutSizingVertical === 'FILL') fillH.add(n.id);
    const el: DesignElement = {
      id: n.id,
      name: n.name,
      path,
      type: n.type,
      parentId,
      childIds: visibleChildren.map((c) => c.id),
      box,
      ignored,
      fixedWidth: true,
      fixedHeight: true,
    };
    if (n.layoutPositioning === 'ABSOLUTE') el.absolute = true;
    if (isText) {
      el.text = n.characters;
      el.font = fontOf(n.style);
      if (paint) el.color = paint;
      el.truncated = n.style.textTruncation === 'ENDING';
      el.fixedWidth = n.style.textAutoResize !== 'WIDTH_AND_HEIGHT';
      el.fixedHeight = !['WIDTH_AND_HEIGHT', 'HEIGHT'].includes(n.style.textAutoResize);
      // A text layer stretched by its auto-layout parent follows the parent, not a fixed size.
      if (n.layoutSizingHorizontal === 'FILL') el.fixedWidth = false;
      if (n.layoutSizingVertical === 'FILL') el.fixedHeight = false;
    } else {
      if (paint) el.fill = paint;
      if (n.layoutSizingHorizontal) el.fixedWidth = n.layoutSizingHorizontal === 'FIXED';
      if (n.layoutSizingVertical) el.fixedHeight = n.layoutSizingVertical === 'FIXED';
    }
    const stroke = solid(n.strokes);
    if (stroke) el.stroke = stroke;
    if (typeof n.cornerRadius === 'number') el.radius = n.cornerRadius;
    if (n.layoutMode === 'HORIZONTAL' || n.layoutMode === 'VERTICAL') {
      el.layout = {
        ...(n.layoutWrap === 'WRAP' ? { wrap: true } : {}),
        direction: n.layoutMode === 'HORIZONTAL' ? 'row' : 'column',
        spaceBetween: n.primaryAxisAlignItems === 'SPACE_BETWEEN',
        padding: [n.paddingTop ?? 0, n.paddingRight ?? 0, n.paddingBottom ?? 0, n.paddingLeft ?? 0],
      };
    }
    elements.push(el);

    const addToken = (styleId: string | undefined, make: (name: string) => Token | undefined) => {
      const name = styleId && styles[styleId]?.name;
      if (!name || seen.has(name)) return;
      const t = make(name);
      if (t) {
        seen.add(name);
        tokens.push(t);
      }
    };
    addToken(n.styles?.fill, (name) => (paint ? { name, kind: 'color', color: paint } : undefined));
    if (isText) addToken(n.styles?.text, (name) => ({ name, kind: 'text', font: fontOf(n.style) }));

    for (const c of visibleChildren) walk(c, n.id, path, ignored);
  };

  walk(root, null, '', false);
  markHandSizedFill(elements, fillW, fillH);
  return { frame, elements, tokens };
}
