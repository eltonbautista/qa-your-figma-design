import { describe, expect, it } from 'vitest';
import { applyIgnore, checkDesign, isConclusive } from '@/lib/check';
import { similarity } from '@/lib/compare/pair';
import { parsePage } from '@/lib/page/parse';
import { parseFigmaLink } from '@/lib/figma/url';
import type { DesignElement, PageElement, RGBA } from '@/lib/types';

const black: RGBA = { r: 0, g: 0, b: 0, a: 1 };
const white: RGBA = { r: 255, g: 255, b: 255, a: 1 };
const frame = { x: 0, y: 0, w: 400, h: 400 };
const d = (id: string, parentId: string | null, o: Partial<DesignElement> = {}): DesignElement => ({
  id, name: id, path: id, type: 'FRAME', parentId, childIds: [], box: frame, ignored: false, fixedWidth: true, fixedHeight: true, ...o,
});
const text = (id: string, t: string, o: Partial<DesignElement> = {}) =>
  d(id, 'root', { text: t, font: { family: 'Inter', size: 16, weight: 400, lineHeight: 20, letterSpacing: 0 }, color: black, box: { x: 10, y: 10, w: 100, h: 20 }, fixedWidth: false, fixedHeight: false, ...o });
const p = (id: string, parentId: string | null, o: Partial<PageElement> = {}): PageElement => ({
  id, selector: id, tag: 'div', parentId, childIds: [], box: frame, color: black, background: { ...black, a: 0 }, radius: 0, truncated: false,
  font: { family: 'Inter', size: 16, weight: 400, lineHeight: 20, letterSpacing: 0 }, ...o,
});
const run = (design: DesignElement[], page: PageElement[]) => checkDesign({ elements: design, tokens: [] }, page);

describe('coverage', () => {
  it('a page with nothing in common is inconclusive, not a pass', () => {
    const r = run([d('root', null, { childIds: ['a'] }), text('a', 'Pricing plans')], [p('0', null), p('1', '0', { text: 'Contact us', box: { x: 10, y: 300, w: 80, h: 20 } })]);
    expect(r.findings).toEqual([]);
    expect(r.coverage).toMatchObject({ matchedText: 0, totalText: 1 });
    expect(r.coverage.missing[0].text).toBe('Pricing plans');
    expect(isConclusive(r.coverage)).toBe(false);
  });
  it('a design with no text is inconclusive', () => {
    expect(isConclusive(run([d('root', null)], [p('0', null)]).coverage)).toBe(false);
  });
});

describe('changed copy', () => {
  const at = { x: 10, y: 10, w: 100, h: 20 };
  it('reports edited words as one text finding', () => {
    const r = run([d('root', null, { childIds: ['a'] }), text('a', 'Start your free trial')], [p('0', null), p('1', '0', { text: 'Start a free trial', box: at })]);
    expect(r.findings.map((f) => f.property)).toEqual(['text']);
  });
  it('reports different words in the same place', () => {
    const r = run([d('root', null, { childIds: ['a'] }), text('a', 'Buy now')], [p('0', null), p('1', '0', { text: 'Sign up', box: at })]);
    expect(r.findings.map((f) => [f.design, f.page])).toEqual([['Buy now', 'Sign up']]);
  });
  it('scores similarity between 0 and 1', () => {
    expect(similarity('Hello', 'hello')).toBe(1);
    expect(similarity('abc', 'xyz')).toBe(0);
  });
});

describe('values that look the same are not findings', () => {
  const pair = (de: Partial<DesignElement>, pe: Partial<PageElement>) =>
    run([d('root', null, { childIds: ['a'], fill: white }), text('a', 'Hi there', de)], [p('0', null, { background: white }), p('1', '0', { text: 'Hi there', box: { x: 10, y: 10, w: 100, h: 20 }, ...pe })]).findings;

  it('999px, 9999px and 50% corners on a pill', () => expect(pair({ radius: 999 }, { radius: 9999 })).toEqual([]));
  it('but a real radius change is', () => expect(pair({ radius: 4 }, { radius: 8 })).toHaveLength(1));
  it('60% black and the grey it blends to', () => {
    expect(pair({ color: { ...black, a: 0.6 } }, { color: { r: 102, g: 102, b: 102, a: 1 } })).toEqual([]);
  });
  it('but 60% black and solid black are not', () => expect(pair({ color: { ...black, a: 0.6 } }, {})).toHaveLength(1));
  it('fractions from clamp() font sizes', () => {
    expect(pair({}, { font: { family: 'inter', size: 16.04, weight: 400, lineHeight: 20, letterSpacing: 0 } })).toEqual([]);
  });
  it('a weight the design does not state', () => {
    expect(pair({ font: { family: 'Inter', size: 16 } }, { font: { family: 'Inter', size: 16, weight: 700, lineHeight: 20, letterSpacing: 0 } })).toEqual([]);
  });
});

it('ignoring a layer ignores what is inside it', () => {
  const out = applyIgnore([d('root', null), d('Art/1', 'root'), d('leaf', 'Art/1'), d('other', 'root')], ['Art/*']);
  expect(out.filter((e) => e.ignored).map((e) => e.id)).toEqual(['Art/1', 'leaf']);
});

it('reads links to whole files, frames and prototypes', () => {
  expect(parseFigmaLink('https://www.figma.com/design/abc/Name')).toEqual({ fileKey: 'abc', nodeId: null });
  expect(parseFigmaLink('https://www.figma.com/proto/abc/Name?node-id=1-2')).toEqual({ fileKey: 'abc', nodeId: '1:2' });
  expect(() => parseFigmaLink('https://www.figma.com/design/abc/Name?node-id=../x')).toThrow(/node-id/);
});

it('thousands of identical labels finish quickly', () => {
  const many = Array.from({ length: 3000 }, (_, i) => text(`t${i}`, 'same'));
  const page = Array.from({ length: 3000 }, (_, i) => p(String(i + 1), '0', { text: 'same' }));
  const t0 = Date.now();
  run([d('root', null, { childIds: many.map((m) => m.id) }), ...many], [p('0', null), ...page]);
  expect(Date.now() - t0).toBeLessThan(3000);
});

describe('a page that lies about itself', () => {
  const raw = (o: object) => ({ id: '0', parentId: null, childIds: ['0'], tag: 'div', selector: '', box: {}, font: {}, ...o });
  it('cannot create loops, duplicates or orphans', () => {
    const out = parsePage([raw({ parentId: '0' }), raw({ childIds: ['1', '0'] }), raw({}), raw({ id: '1', parentId: '0' }), raw({ id: '2', parentId: '9' }), null, 7]);
    expect(out.map((e) => [e.id, e.parentId, e.childIds])).toEqual([['0', null, ['1']], ['1', '0', []]]);
  });
  it('cannot send endless text or a non-list', () => {
    expect(parsePage([raw({ text: 'x'.repeat(1e6) })])[0].text).toHaveLength(2000);
    expect(parsePage({ length: 5 })).toEqual([]);
  });
});

it('thousands of long, nearly equal texts finish quickly', () => {
  const long = (i: number) => `${'lorem ipsum dolor '.repeat(100)}${i}`;
  const many = Array.from({ length: 300 }, (_, i) => text(`t${i}`, long(i)));
  const page = Array.from({ length: 5000 }, (_, i) => p(String(i + 1), '0', { text: `${long(i)} b` }));
  const t0 = Date.now();
  run([d('root', null, { childIds: many.map((m) => m.id) }), ...many], [p('0', null), ...page]);
  expect(Date.now() - t0).toBeLessThan(4000);
});
