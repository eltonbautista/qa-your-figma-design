import { designFromSvg, type XmlNode } from '@/lib/design/svg';
import type { DesignSource } from '@/lib/types';
import { loadImage } from './images';

/** A design in this browser tab: the measurements, and the picture shown next to the page. */
export interface ImportedDesign {
  key: string;
  design: DesignSource;
  image: Blob;
  /** Only for PNGs: how many image pixels make one page pixel. */
  scale?: number;
  /** The picture was drawn by this browser, so fonts that aren't installed look different. */
  approximatePicture?: boolean;
}

export const newKey = () => crypto.randomUUID();
const baseName = (n: string) => n.replace(/\.(svg|png)$/i, '').replace(/@\d(\.\d+)?x$/i, '').trim();

export const FIG_HELP =
  'Figma’s .fig files use a private format that only Figma can open. Instead, paste the file’s link in “Figma link”, or select your frames in Figma and export them as SVG.';

/** Exports are often 2x. Trust "@2x" in the name, otherwise assume anything wider than a desktop is 2x. */
export function guessScale(fileName: string, width: number): number {
  const m = fileName.match(/@(\d(?:\.\d+)?)x\.png$/i);
  if (m) return Number(m[1]);
  return width > 2000 ? 2 : 1;
}

export function pngDesign(name: string, natural: { width: number; height: number }, scale: number): DesignSource {
  return {
    name, origin: 'png', elements: [], tokens: [],
    frame: { width: Math.round(natural.width / scale), height: Math.round(natural.height / scale) },
  };
}

export function svgDesign(svg: string, name: string): DesignSource {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  if (doc.querySelector('parsererror')) throw new Error(`${name} is not a valid SVG file.`);
  const ctx = document.createElement('canvas').getContext('2d');
  return designFromSvg(doc.documentElement as unknown as XmlNode, name, (text, f) => {
    if (!ctx) return text.length * f.size * 0.52;
    ctx.font = `${f.weight ?? 400} ${f.size}px "${f.family.replace(/["\\]/g, '')}", sans-serif`;
    return ctx.measureText(text).width;
  });
}

/** Reads dropped or chosen files. A PNG with the same name as an SVG becomes that SVG's picture. */
export async function importFiles(files: File[]): Promise<{ designs: ImportedDesign[]; problems: string[] }> {
  const designs: ImportedDesign[] = [];
  const problems: string[] = [];
  const isSvg = (f: File) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name);
  const isPng = (f: File) => f.type === 'image/png' || /\.png$/i.test(f.name);
  const pngs = new Map(files.filter(isPng).map((f) => [baseName(f.name), f]));

  for (const f of files) {
    try {
      if (f.size > 40 * 1024 * 1024) throw new Error(`${f.name} is larger than 40 MB.`);
      if (/\.fig$/i.test(f.name)) throw new Error(FIG_HELP);
      if (isSvg(f)) {
        const text = await f.text();
        const design = svgDesign(text, f.name);
        const picture = pngs.get(baseName(f.name));
        if (picture) pngs.delete(baseName(f.name));
        designs.push({ key: newKey(), design, image: picture ?? new Blob([text], { type: 'image/svg+xml' }), approximatePicture: !picture });
      } else if (!isPng(f)) {
        throw new Error(`${f.name} is not an SVG or PNG file.`);
      }
    } catch (e) {
      problems.push(e instanceof Error ? e.message : `${f.name} could not be read.`);
    }
  }
  for (const f of pngs.values()) {
    try {
      const img = await loadImage(f);
      const natural = { width: img.naturalWidth, height: img.naturalHeight };
      const scale = guessScale(f.name, natural.width);
      designs.push({ key: newKey(), design: pngDesign(baseName(f.name), natural, scale), image: f, scale });
    } catch {
      problems.push(`${f.name} could not be read as an image.`);
    }
  }
  return { designs, problems };
}
