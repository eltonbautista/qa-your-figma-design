import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeFigma, MAINIT_IGNORE } from '@/lib/figma/normalize';
import { pairElements } from '@/lib/compare/pair';
import { compareElements } from '@/lib/compare/rules';
import { suppressKnockOn } from '@/lib/compare/suppress';
import type { Category, Finding, PageElement } from '@/lib/types';
import { CATEGORY, expected, findingsOnBug, falsePositives, missingBugs, bugNode } from '../helpers/answer-key';

const fx = (f: string) => JSON.parse(fs.readFileSync(path.join(__dirname, '../../fixtures/mainit-pa', f), 'utf8'));
const { elements: design, tokens } = normalizeFigma(fx('figma-nodes.json'), '1:198', MAINIT_IGNORE);
const page: PageElement[] = fx('page-elements.json');
const { pairs } = pairElements(design, page);
const raw = compareElements(design, page, pairs, tokens);
const top = suppressKnockOn(raw, design);

const onBug = (n: number): Finding[] => findingsOnBug(top, n);
const one = (n: number): Finding => {
  const fs = onBug(n);
  expect(fs.length, `bug ${n}`).toBeGreaterThan(0);
  return fs[0];
};

describe('compareElements', () => {
  it('raw findings are flat', () => {
    for (const f of raw) expect(f.related).toEqual([]);
  });
  it('finding ids', () => {
    for (const f of raw) expect(f.id).toBe(`${f.figmaNodeId}:${f.category}:${f.property}`);
    expect(new Set(raw.map((f) => f.id)).size).toBe(raw.length);
  });
  it('never compares ignored elements', () => {
    const ignored = new Set(design.filter((d) => d.ignored).map((d) => d.id));
    for (const f of raw) expect(ignored.has(f.figmaNodeId), f.id).toBe(false);
  });
});

describe('Mainit Pa answer key', () => {
  it('answer key is complete (no vacuous pass)', () => {
    expect(expected.bugs).toHaveLength(7);
    for (const b of expected.bugs) expect(CATEGORY[b.id], `bug ${b.id}`).toBeDefined();
  });
  it('finds all 7', () => {
    for (const b of expected.bugs) expect(onBug(b.id).length, `bug ${b.id}`).toBeGreaterThan(0);
  });

  it('bug values', () => {
    const b1 = one(1);
    expect(b1.design).toBe('#5B2A87');
    expect(b1.page).toBe('#5A2A86');
    expect(b1.token).toBe('Ube/700');

    const b2 = one(2);
    expect(b2.design).toBe(23);
    expect(b2.page).toBe(24);

    const b3 = onBug(3);
    expect(b3).toHaveLength(2);
    const size = b3.find((f) => f.property === 'fontSize')!;
    const weight = b3.find((f) => f.property === 'fontWeight')!;
    expect([size.design, size.page]).toEqual([21, 22]);
    expect([weight.design, weight.page]).toEqual([700, 600]);

    const b4 = one(4);
    expect([b4.design, b4.page]).toEqual([12, 20]);

    const b5 = one(5);
    expect([b5.design, b5.page]).toEqual(['34,35', '32,32']);

    const b6 = one(6);
    expect(b6.note).toMatch(/1\.8:1/);
    expect(b6.note).toMatch(/6\.0:1/);

    const b7 = one(7);
    expect([b7.design, b7.page]).toEqual(['truncated', 'full']);
  });

  it('no false positives', () => {
    const fps = falsePositives(top);
    expect(fps).toEqual([]);
  });

  it('step 3 width reported', () => {
    const f = top.find((x) => x.figmaNodeId === '1:611' && x.category === 'size' && x.property === 'width');
    expect(f).toBeDefined();
    expect(f!.design).toBe(368);
    expect(Math.abs(Number(f!.page) - 410.67)).toBeLessThanOrEqual(0.5);
    for (const child of ['1:614', '1:615']) {
      expect(top.some((x) => x.figmaNodeId === child), child).toBe(false);
      const inRaw = raw.filter((x) => x.figmaNodeId === child && x.category === 'size');
      for (const r of inRaw) expect(f!.related.map((x) => x.id)).toContain(r.id);
    }
  });

  it('bug5 stays top-level', () => {
    const f = top.find((x) => x.figmaNodeId === '1:612' && x.category === 'position');
    expect(f).toBeDefined();
    const all = (fs: Finding[]): Finding[] => fs.flatMap((x) => [x, ...all(x.related)]);
    expect(all(top.flatMap((x) => x.related)).some((x) => x.figmaNodeId === '1:612' && x.category === 'position')).toBe(false);
  });

  it('no position findings in space-between rows', () => {
    expect(raw.some((f) => f.figmaNodeId === '1:203' && f.category === 'position')).toBe(false);
    const nav = new Set(design.find((d) => d.id === '1:203')!.childIds);
    expect(raw.some((f) => nav.has(f.figmaNodeId) && f.category === 'position')).toBe(false);
  });
});

describe('suppressKnockOn', () => {
  const base = { selector: 's', designBox: { x: 0, y: 0, w: 1, h: 1 }, pageBox: { x: 0, y: 0, w: 1, h: 1 }, related: [] };
  const mk = (figmaNodeId: string, category: Category, property: string): Finding => ({
    ...base, id: `${figmaNodeId}:${category}:${property}`, figmaNodeId, layerPath: figmaNodeId, category, property, design: 1, page: 2,
  });
  it('folds size into nearest ancestor with a finding, keeps others top-level', () => {
    // 1:611 > 1:614 (text) — a size finding on 1:614 folds, a colour finding does not.
    const parent = mk('1:611', 'size', 'width');
    const childSize = mk('1:614', 'size', 'width');
    const childColor = mk('1:614', 'color', 'color');
    const out = suppressKnockOn([parent, childSize, childColor], design);
    expect(out.map((f) => f.id)).toEqual([parent.id, childColor.id]);
    expect(out[0].related.map((f) => f.id)).toEqual([childSize.id]);
  });
  it('keeps size top-level when no ancestor has a finding', () => {
    const out = suppressKnockOn([mk('1:614', 'size', 'width')], design);
    expect(out).toHaveLength(1);
  });
  it('never uses the root frame as a fold host', () => {
    const root = design.find((d) => d.parentId === null)!;
    const rootFill = mk(root.id, 'color', 'fill');
    const stepWidth = mk('1:611', 'size', 'width');
    const out = suppressKnockOn([rootFill, stepWidth], design);
    expect(out.map((f) => f.id)).toEqual([rootFill.id, stepWidth.id]);
    expect(out[0].related).toEqual([]);
  });
});

describe('root frame size', () => {
  // Probe: the root frame has a fixed height and the page's outer wrapper is 200px taller.
  const root = design.find((d) => d.parentId === null)!;
  const rootPageId = pairs.get(root.id)!;
  const forcedDesign = design.map((d) => (d.id === root.id ? { ...d, fixedHeight: true } : d));
  const tallerPage = page.map((p) => (p.id === rootPageId ? { ...p, box: { ...p.box, h: p.box.h + 200 } } : p));
  const probeRaw = compareElements(forcedDesign, tallerPage, pairs, tokens);
  const probeTop = suppressKnockOn(probeRaw, forcedDesign);

  it('is never size-checked', () => {
    expect(probeRaw.some((f) => f.figmaNodeId === root.id && f.category === 'size')).toBe(false);
    expect(probeTop.some((f) => f.figmaNodeId === root.id)).toBe(false);
  });
  it('does not swallow bug #7 or step-3 size findings', () => {
    const topLevel = (node: string) => probeTop.some((f) => f.figmaNodeId === node && f.category === 'size' && f.property === 'width');
    expect(topLevel(bugNode(7)), 'bug 7 width').toBe(true);
    expect(topLevel('1:611'), '1:611 width').toBe(true);
  });
  it('answer key still 7/7, FP 0', () => {
    expect(missingBugs(probeTop)).toEqual([]);
    expect(falsePositives(probeTop)).toEqual([]);
  });
});
