import type { Box, DesignElement, DesignFont, DesignSource, RGBA, Token } from '@/lib/types';
import { UserFacingError } from '@/lib/user-error';

export const DESIGN_LIMITS = { minWidth: 200, maxWidth: 4000, maxHeight: 12_000, elements: 6000, tokens: 1000, text: 5000, name: 300, path: 2000 } as const;

type Obj = Record<string, unknown>;
const bad = (what: string): never => {
  throw new UserFacingError(`The design data is not valid (${what}). Import the design again.`);
};
const obj = (v: unknown, what: string): Obj => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : bad(what));
const num = (v: unknown, what: string): number => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7 ? v : bad(what));
const optNum = (v: unknown, what: string) => (v === undefined || v === null ? undefined : num(v, what));
const str = (v: unknown, max: number, what: string): string => (typeof v === 'string' ? v.slice(0, max) : bad(what));
const list = (v: unknown, max: number, what: string): unknown[] => (Array.isArray(v) && v.length <= max ? v : bad(what));

const box = (v: unknown): Box => {
  const b = obj(v, 'box');
  return { x: num(b.x, 'box'), y: num(b.y, 'box'), w: num(b.w, 'box'), h: num(b.h, 'box') };
};
const color = (v: unknown): RGBA | undefined => {
  if (v === undefined || v === null) return undefined;
  const c = obj(v, 'colour');
  const channel = (x: unknown, max: number) => Math.min(max, Math.max(0, num(x, 'colour')));
  return { r: channel(c.r, 255), g: channel(c.g, 255), b: channel(c.b, 255), a: channel(c.a, 1) };
};
const font = (v: unknown): DesignFont | undefined => {
  if (v === undefined || v === null) return undefined;
  const f = obj(v, 'font');
  return {
    family: str(f.family, 200, 'font'), size: num(f.size, 'font'), weight: optNum(f.weight, 'font'),
    lineHeight: optNum(f.lineHeight, 'font'), letterSpacing: optNum(f.letterSpacing, 'font'),
  };
};

/** Drops undefined keys, so optional fields stay absent. */
const compact = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

function element(v: unknown): DesignElement {
  const e = obj(v, 'layer');
  const layout = e.layout === undefined ? undefined : obj(e.layout, 'layout');
  const ink = e.ink === undefined ? undefined : obj(e.ink, 'ink');
  return compact<DesignElement>({
    id: str(e.id, 200, 'id'),
    name: str(e.name, DESIGN_LIMITS.name, 'name'),
    path: str(e.path, DESIGN_LIMITS.path, 'path'),
    type: str(e.type, 40, 'type'),
    parentId: e.parentId === null ? null : str(e.parentId, 200, 'parent'),
    childIds: list(e.childIds, DESIGN_LIMITS.elements, 'children').map((c) => str(c, 200, 'children')),
    box: box(e.box),
    ignored: e.ignored === true,
    fixedWidth: e.fixedWidth === true,
    fixedHeight: e.fixedHeight === true,
    absolute: e.absolute === true ? true : undefined,
    inferred: e.inferred === true ? true : undefined,
    truncated: typeof e.truncated === 'boolean' ? e.truncated : undefined,
    text: e.text === undefined ? undefined : str(e.text, DESIGN_LIMITS.text, 'text'),
    font: font(e.font),
    color: color(e.color),
    fill: color(e.fill),
    stroke: color(e.stroke),
    radius: optNum(e.radius, 'radius'),
    ink: ink && { x: num(ink.x, 'ink'), baseline: num(ink.baseline, 'ink') },
    layout: layout && compact({
      wrap: layout.wrap === true ? true : undefined,
      direction: layout.direction === 'row' ? ('row' as const) : ('column' as const),
      spaceBetween: layout.spaceBetween === true,
      padding: list(layout.padding, 4, 'padding').map((p) => num(p, 'padding')) as [number, number, number, number],
    }),
  });
}

/**
 * The design comes from the visitor's browser, so nothing about it is trusted: every field is
 * copied by name with its type checked, links between layers must exist, and sizes are capped.
 */
export function parseDesign(raw: unknown): DesignSource {
  const d = obj(raw, 'design');
  const f = obj(d.frame, 'frame');
  const frame = { width: num(f.width, 'frame'), height: num(f.height, 'frame') };
  const name = str(d.name, DESIGN_LIMITS.name, 'name') || 'Design';
  checkFrameSize(name, frame);
  const origin = d.origin === 'svg' || d.origin === 'png' ? d.origin : 'figma';
  const elements = list(d.elements, DESIGN_LIMITS.elements, 'too many layers').map(element);

  // Parents must come first. That also rules out loops, which the comparison would follow forever.
  const seen = new Set<string>();
  const byId = new Map(elements.map((e) => [e.id, e]));
  for (const e of elements) {
    if (seen.has(e.id) || (e.parentId !== null && !seen.has(e.parentId))) bad('layer order');
    // Each child belongs to one parent. Otherwise a small file could describe millions of pairs.
    if (new Set(e.childIds).size !== e.childIds.length || !e.childIds.every((c) => byId.get(c)?.parentId === e.id)) bad('children');
    seen.add(e.id);
  }

  const tokens = list(d.tokens, DESIGN_LIMITS.tokens, 'tokens').map((v): Token => {
    const t = obj(v, 'token');
    return compact<Token>({ name: str(t.name, 200, 'token'), kind: t.kind === 'text' ? 'text' : 'color', color: color(t.color), font: font(t.font) });
  });
  const figmaUrl = typeof d.figmaUrl === 'string' && /^https:\/\/([a-z0-9-]+\.)?figma\.com\//i.test(d.figmaUrl) ? d.figmaUrl.slice(0, 500) : undefined;
  return compact<DesignSource>({ name, origin, figmaUrl, frame, elements, tokens });
}

export function checkFrameSize(name: string, { width, height }: { width: number; height: number }): void {
  const { minWidth, maxWidth, maxHeight } = DESIGN_LIMITS;
  if (width < minWidth || width > maxWidth || height < 1 || height > maxHeight) {
    throw new UserFacingError(
      `“${name}” is ${Math.round(width)}×${Math.round(height)} px. Pick a frame that is a whole screen, ${minWidth} to ${maxWidth} px wide and up to ${maxHeight} px tall.`,
    );
  }
}
