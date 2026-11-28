import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { normalizeFigma, MAINIT_IGNORE } from '@/lib/figma/normalize';
import { toHex, contrastRatio, nearestToken } from '@/lib/compare/color';
import type { RGBA } from '@/lib/types';

const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../../fixtures/mainit-pa/figma-nodes.json'), 'utf8'));
const { tokens } = normalizeFigma(raw, '1:198', MAINIT_IGNORE);
const rgb = (hex: string): RGBA => ({
  r: parseInt(hex.slice(1, 3), 16),
  g: parseInt(hex.slice(3, 5), 16),
  b: parseInt(hex.slice(5, 7), 16),
  a: 1,
});

describe('color helpers', () => {
  it('toHex', () => expect(toHex({ r: 91, g: 42, b: 135, a: 1 })).toBe('#5B2A87'));
  it('toHex pads', () => expect(toHex({ r: 0, g: 10, b: 255, a: 1 })).toBe('#000AFF'));
  it('contrast of bug 6 design colour', () => {
    expect(Math.abs(contrastRatio(rgb('#D2B48C'), rgb('#FBF4E6')) - 1.8)).toBeLessThanOrEqual(0.1);
  });
  it('contrast of bug 6 page colour', () => {
    expect(Math.abs(contrastRatio(rgb('#6B5A4B'), rgb('#FBF4E6')) - 6.0)).toBeLessThanOrEqual(0.2);
  });
  it('contrast is symmetric', () => {
    expect(contrastRatio(rgb('#000000'), rgb('#FFFFFF'))).toBeCloseTo(21, 5);
    expect(contrastRatio(rgb('#FFFFFF'), rgb('#000000'))).toBeCloseTo(21, 5);
  });
  it('nearestToken near miss', () => {
    expect(nearestToken(rgb('#5B2A87'), tokens)).toEqual({ name: 'Ube/700', exact: false });
  });
  it('nearestToken exact', () => {
    expect(nearestToken(rgb('#5A2A86'), tokens)).toEqual({ name: 'Ube/700', exact: true });
  });
  it('nearestToken none', () => expect(nearestToken(rgb('#5B2A87'), [])).toBeUndefined());
});
