import type { Box, DesignElement, Font, RGBA, Token } from '@/lib/types';

export const MAINIT_IGNORE = ['Hero Illustration', 'Art/*', 'Banig Divider', 'Sun Mark'];

/* eslint-disable @typescript-eslint/no-explicit-any */
type FNode = any;

function matchesIgnore(name: string, patterns: string[]): boolean {
  return patterns.some((p) => (p.endsWith('*') ? name.startsWith(p.slice(0, -1)) : name === p));
}

function solid(paints: FNode[] | undefined): RGBA | undefined {
  const p = paints?.find((x) => x.type === 'SOLID' && x.visible !== false);
  if (!p) return undefined;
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
  const frame = { width: fb.width, height: fb.height };
  const elements: DesignElement[] = [];
  const tokens: Token[] = [];
  const seen = new Set<string>();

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
    if (isText) {
      el.text = n.characters;
      el.font = fontOf(n.style);
      if (paint) el.color = paint;
      el.truncated = n.style.textTruncation === 'ENDING';
      el.fixedWidth = n.style.textAutoResize !== 'WIDTH_AND_HEIGHT';
      el.fixedHeight = !['WIDTH_AND_HEIGHT', 'HEIGHT'].includes(n.style.textAutoResize);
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
  return { frame, elements, tokens };
}
