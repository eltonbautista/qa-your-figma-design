import type { PageElement, RGBA } from '@/lib/types';

const MAX_ELEMENTS = 6000;
const MAX_TEXT = 2000;

/**
 * Checks what came back from the browser. The page under test is untrusted, and the comparison
 * follows parent links, so a loop in them would never end. Children are rebuilt from the parents.
 */
export function parsePage(raw: unknown): PageElement[] {
  if (!Array.isArray(raw)) return [];
  const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  const color = (v: unknown): RGBA => {
    const c = (v ?? {}) as Record<string, unknown>;
    return { r: num(c.r), g: num(c.g), b: num(c.b), a: num(c.a) };
  };
  const byId = new Map<string, PageElement>();
  for (const item of raw.slice(0, MAX_ELEMENTS)) {
    if (item === null || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const id = str(e.id, 20);
    const parentId = typeof e.parentId === 'string' ? e.parentId : null;
    if (!id || byId.has(id) || (parentId !== null && !byId.has(parentId))) continue;
    const box = (e.box ?? {}) as Record<string, unknown>;
    const font = (e.font ?? {}) as Record<string, unknown>;
    const ink = e.ink as Record<string, unknown> | undefined;
    byId.set(id, {
      id,
      selector: str(e.selector, 2000),
      tag: str(e.tag, 100),
      parentId,
      childIds: [],
      box: { x: num(box.x), y: num(box.y), w: num(box.w), h: num(box.h) },
      ...(typeof e.text === 'string' ? { text: str(e.text, MAX_TEXT) } : {}),
      ...(typeof e.fullText === 'string' ? { fullText: str(e.fullText, MAX_TEXT) } : {}),
      ...(ink ? { ink: { x: num(ink.x), baseline: num(ink.baseline) } } : {}),
      font: {
        family: str(font.family, 200), size: num(font.size, 16), weight: num(font.weight, 400),
        lineHeight: num(font.lineHeight), letterSpacing: num(font.letterSpacing),
      },
      color: color(e.color),
      background: color(e.background),
      ...(e.border ? { border: color(e.border) } : {}),
      radius: num(e.radius),
      truncated: e.truncated === true,
    });
    if (parentId !== null) byId.get(parentId)!.childIds.push(id);
  }
  return [...byId.values()];
}
