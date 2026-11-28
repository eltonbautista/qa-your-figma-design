import { describe, it, expect } from 'vitest';
import { PNG } from 'pngjs';
import { fitToSize, pixelDiff } from '@/lib/diff';

const solid = (w: number, h: number, rgb: [number, number, number]): Buffer => {
  const p = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) {
    p.data[i * 4] = rgb[0]; p.data[i * 4 + 1] = rgb[1]; p.data[i * 4 + 2] = rgb[2]; p.data[i * 4 + 3] = 255;
  }
  return PNG.sync.write(p);
};

describe('fitToSize', () => {
  it('crops taller images', () => {
    const out = PNG.sync.read(fitToSize(solid(10, 20, [0, 0, 0]), 10, 10));
    expect([out.width, out.height]).toEqual([10, 10]);
  });
  it('pads shorter images with white', () => {
    const out = PNG.sync.read(fitToSize(solid(10, 5, [0, 0, 0]), 10, 10));
    expect([out.width, out.height]).toEqual([10, 10]);
    const px = (x: number, y: number) => Array.from(out.data.subarray((y * 10 + x) * 4, (y * 10 + x) * 4 + 4));
    expect(px(0, 4)).toEqual([0, 0, 0, 255]);
    expect(px(0, 5)).toEqual([255, 255, 255, 255]);
    expect(px(9, 9)).toEqual([255, 255, 255, 255]);
  });
});

describe('pixelDiff', () => {
  it('identical images have 0 mismatches', () => {
    const a = solid(10, 10, [10, 20, 30]);
    const r = pixelDiff(a, a);
    expect(r.mismatchedPixels).toBe(0);
    expect(PNG.sync.read(r.diff).width).toBe(10);
  });
  it('different images mismatch', () => {
    expect(pixelDiff(solid(10, 10, [0, 0, 0]), solid(10, 10, [255, 255, 255])).mismatchedPixels).toBe(100);
  });
});
