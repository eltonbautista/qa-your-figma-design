import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeFigma, MAINIT_IGNORE } from '@/lib/figma/normalize';

const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../../fixtures/mainit-pa/figma-nodes.json'), 'utf8'));
const { frame, elements, tokens } = normalizeFigma(raw, '1:198', MAINIT_IGNORE);
const byId = new Map(elements.map((e) => [e.id, e]));
const el = (id: string) => {
  const e = byId.get(id);
  if (!e) throw new Error(`missing ${id}`);
  return e;
};
const hex = (c: { r: number; g: number; b: number }) =>
  '#' + [c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();

describe('normalizeFigma', () => {
  it('frame size', () => expect(frame).toEqual({ width: 1440, height: 2570 }));
  it('bug1 fill', () => expect(el('1:218').fill).toEqual({ r: 0x5b, g: 0x2a, b: 0x87, a: 1 }));
  it('bug3 font', () => {
    const e = el('I1:408;1:192');
    expect(e.font?.size).toBe(21);
    expect(e.font?.weight).toBe(700);
    expect(e.text).toBe('Ube Cheese Pandesal');
  });
  it('bug4 radius', () => {
    expect(el('1:534').radius).toBe(12);
    expect(el('1:345').radius).toBe(20);
  });
  it('bug5 box', () => {
    const c = el('1:612'), p = el('1:611');
    expect(c.box.x - p.box.x).toBe(34);
    expect(c.box.y - p.box.y).toBe(35);
    expect(p.layout).toBeUndefined();
  });
  it('bug6 color', () => expect(hex(el('1:624').color!)).toBe('#D2B48C'));
  it('bug7 truncation', () => {
    const e = el('1:206');
    expect(e.truncated).toBe(true);
    expect(e.fixedWidth).toBe(true);
    expect(e.box.w).toBe(84);
  });
  it('cards row', () => {
    expect(el('1:344').layout?.direction).toBe('row');
    expect(el('1:344').layout?.spaceBetween).toBe(false);
  });
  it('hidden excluded', () => {
    expect(byId.has('1:536')).toBe(false);
    expect(byId.has('1:564')).toBe(false);
  });
  it('ignored flagged', () => {
    const walk = (id: string) => { expect(el(id).ignored).toBe(true); el(id).childIds.forEach(walk); };
    walk('1:226');
    expect(el('1:215').ignored).toBe(false);
  });
  it('tokens', () => {
    const ube = tokens.find((t) => t.name === 'Ube/700');
    expect(ube?.kind).toBe('color');
    expect(hex(ube!.color!)).toBe('#5A2A86');
    const h3 = tokens.find((t) => t.name === 'Heading/H3');
    expect(h3?.font?.size).toBe(22);
    expect(h3?.font?.weight).toBe(600);
  });
});
