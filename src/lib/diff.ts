import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

/** Crops to width×height, or pads right/bottom with opaque white. */
export function fitToSize(png: Buffer, width: number, height: number): Buffer {
  const src = PNG.sync.read(png);
  const out = new PNG({ width, height });
  out.data.fill(255);
  PNG.bitblt(src, out, 0, 0, Math.min(src.width, width), Math.min(src.height, height), 0, 0);
  return PNG.sync.write(out);
}

export function pixelDiff(a: Buffer, b: Buffer): { diff: Buffer; mismatchedPixels: number } {
  const pa = PNG.sync.read(a);
  const pb = PNG.sync.read(b);
  if (pa.width !== pb.width || pa.height !== pb.height) {
    throw new Error(`Image sizes differ: ${pa.width}x${pa.height} vs ${pb.width}x${pb.height}`);
  }
  const diff = new PNG({ width: pa.width, height: pa.height });
  const mismatchedPixels = pixelmatch(pa.data, pb.data, diff.data, pa.width, pa.height, { threshold: 0.1 });
  return { diff: PNG.sync.write(diff), mismatchedPixels };
}
