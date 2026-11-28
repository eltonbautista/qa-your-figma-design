import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeFigma, MAINIT_IGNORE } from '@/lib/figma/normalize';
import { pairElements, boxDistance, normalizeText } from '@/lib/compare/pair';
import type { PageElement } from '@/lib/types';

const fx = (f: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '../../fixtures/mainit-pa', f), 'utf8'));
const { elements: design } = normalizeFigma(fx('figma-nodes.json'), '1:198', MAINIT_IGNORE);
const page: PageElement[] = fx('page-elements.json');
const { pairs, unpaired } = pairElements(design, page);
const pageById = new Map(page.map((p) => [p.id, p]));
const designById = new Map(design.map((d) => [d.id, d]));
const paired = (designId: string) => {
  const pid = pairs.get(designId);
  if (pid === undefined) throw new Error(`${designId} not paired`);
  return pageById.get(pid)!;
};

describe('helpers', () => {
  it('boxDistance sums absolute differences', () => {
    expect(boxDistance({ x: 0, y: 0, w: 10, h: 10 }, { x: 1, y: -2, w: 13, h: 6 })).toBe(1 + 2 + 3 + 4);
  });
  it('normalizeText collapses whitespace, lower-cases, strips trailing ellipsis', () => {
    expect(normalizeText('  Delivery\n  Areas… ')).toBe('delivery areas');
    expect(normalizeText('Hello...')).toBe('hello');
  });
});

describe('pairElements (Mainit Pa fixture)', () => {
  it('pairs text exactly', () => {
    expect(paired('1:342').text).toBe('Fresh out of the pugon.');
  });

  it('repeated text pairs to nearest', () => {
    const a = paired('I1:218;1:130'), b = paired('I1:620;1:130');
    expect(a.id).not.toBe(b.id);
    expect(Math.abs(a.box.y - designById.get('I1:218;1:130')!.box.y)).toBeLessThanOrEqual(20);
    expect(Math.abs(b.box.y - designById.get('I1:620;1:130')!.box.y)).toBeLessThanOrEqual(20);
  });

  it('four "Add" buttons pair distinctly', () => {
    const nav = paired('I1:208;1:134');
    expect(nav.text).toBe('Order na');
    const adds = ['I1:345;1:196;1:134', 'I1:408;1:196;1:134', 'I1:595;1:134'].map((id) => paired(id).id);
    expect(new Set(adds).size).toBe(3);
    expect(adds).not.toContain(nav.id);
  });

  it('pairs containers via children', () => {
    const p = paired('1:344');
    expect(Math.abs(p.box.x - 80)).toBeLessThanOrEqual(2);
    expect(Math.abs(p.box.w - 1280)).toBeLessThanOrEqual(2);
  });

  it('button container may share the text element', () => {
    const text = paired('I1:218;1:130');
    const parent = pageById.get(text.parentId!)!;
    const target = { x: 0, y: 0, w: 204, h: 52 };
    const size = (b: { w: number; h: number }) => boxDistance({ x: 0, y: 0, w: b.w, h: b.h }, target);
    const expected = size(text.box) <= size(parent.box) ? text : parent;
    expect(paired('1:218').id).toBe(expected.id);
  });

  it('bug sites all paired', () => {
    for (const id of ['1:218', '1:344', 'I1:408;1:192', '1:534', '1:612', '1:611', '1:624', '1:206']) {
      expect(pairs.has(id), id).toBe(true);
    }
  });

  it('ignored never paired', () => {
    for (const d of design) if (d.ignored) expect(pairs.has(d.id), d.id).toBe(false);
  });

  it('every non-ignored design text pairs', () => {
    const missing = design.filter((d) => !d.ignored && d.text !== undefined && !pairs.has(d.id)).map((d) => d.id);
    expect(missing).toEqual([]);
  });

  it('reports unpaired counts', () => {
    const designCount = design.filter((d) => !d.ignored && !pairs.has(d.id)).length;
    const pageCount = page.filter((p) => ![...pairs.values()].includes(p.id)).length;
    expect(unpaired).toEqual({ design: designCount, page: pageCount });
  });
});

describe('pairElements: document elements', () => {
  // body is sized by the viewport, which the tool sets to the frame size, so it "matches" any root frame.
  const font = { family: 'x', size: 16, weight: 400, lineHeight: 24, letterSpacing: 0 };
  const clear = { r: 0, g: 0, b: 0, a: 0 };
  const el = (id: string, tag: string, parentId: string | null, childIds: string[], box: PageElement['box'], text?: string): PageElement => ({
    id, selector: id, tag, parentId, childIds, box, font, color: clear, background: clear, radius: 0, truncated: false, ...(text ? { text } : {}),
  });
  const pageEls: PageElement[] = [
    el('html', 'html', null, ['body'], { x: 0, y: 0, w: 480, h: 484 }),
    el('body', 'body', 'html', ['wrap'], { x: 0, y: 0, w: 480, h: 484 }),
    el('wrap', 'div', 'body', ['card'], { x: 0, y: 0, w: 480, h: 472 }), // content 12px shorter than the frame
    el('card', 'section', 'wrap', ['t'], { x: 40, y: 40, w: 400, h: 392 }),
    el('t', 'p', 'card', [], { x: 72, y: 72, w: 90, h: 16 }, 'Hello'),
  ];
  const designEls = normalizeFigma({ nodes: { '1:1': { document: {
    id: '1:1', name: 'Root', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 480, height: 484 }, fills: [],
    layoutMode: 'VERTICAL', paddingLeft: 40, paddingTop: 40, children: [{
      id: '1:2', name: 'Card', type: 'FRAME', absoluteBoundingBox: { x: 40, y: 40, width: 400, height: 404 }, fills: [],
      layoutMode: 'VERTICAL', paddingLeft: 32, paddingTop: 32, layoutSizingHorizontal: 'FILL', layoutSizingVertical: 'HUG', children: [{
        id: '1:3', name: 'Hello', type: 'TEXT', characters: 'Hello', absoluteBoundingBox: { x: 72, y: 72, width: 90, height: 16 }, fills: [],
        style: { fontFamily: 'x', fontSize: 16, fontWeight: 400, lineHeightPx: 24, textAutoResize: 'WIDTH_AND_HEIGHT' },
      }],
    }],
  } } } }, '1:1', []).elements;

  it('the root frame pairs to the page wrapper, not body, when a real element is available', () => {
    const { pairs: p } = pairElements(designEls, pageEls);
    expect(p.get('1:2')).toBe('card');
    expect(p.get('1:1')).toBe('wrap');
  });
});
