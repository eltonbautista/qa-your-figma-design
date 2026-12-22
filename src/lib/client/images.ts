import pixelmatch from 'pixelmatch';

export interface ResultImages { figma: string; page: string; diff: string | null }

export function base64ToBlob(b64: string, type: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file could not be read as an image.')); };
    img.src = url;
  });
}

function draw(img: HTMLImageElement, width: number, height: number, drawHeight: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('canvas unavailable');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, drawHeight);
  return { canvas, ctx };
}

const toBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('canvas too large'))), 'image/png'));

/** Crops the page screenshot to the frame, or pads it with white, so both pictures line up. */
export async function fitPage(page: Blob, frame: { width: number; height: number }): Promise<Blob> {
  const img = await loadImage(page);
  return toBlob(draw(img, frame.width, frame.height, img.naturalHeight).canvas);
}

/** Marks changed pixels. Runs here rather than on the server, so the design picture is never uploaded. */
export async function diffImages(figma: Blob, page: Blob, frame: { width: number; height: number }): Promise<Blob | null> {
  try {
    const [a, b] = await Promise.all([loadImage(figma), loadImage(page)]);
    const { width, height } = frame;
    const da = draw(a, width, height, height).ctx.getImageData(0, 0, width, height);
    const db = draw(b, width, height, height).ctx.getImageData(0, 0, width, height);
    const out = new ImageData(width, height);
    pixelmatch(da.data, db.data, out.data, width, height, { threshold: 0.1 });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.putImageData(out, 0, 0);
    return await toBlob(canvas);
  } catch {
    // Some SVG features stop the browser from reading the pixels back, and phones cap canvas size.
    return null;
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Could not read the image.'));
    r.readAsDataURL(blob);
  });
}
