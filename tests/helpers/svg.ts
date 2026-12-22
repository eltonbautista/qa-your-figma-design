import fs from 'node:fs';
import { DOMParser } from '@xmldom/xmldom';
import { designFromSvg, type XmlNode } from '@/lib/design/svg';

export function designFromSvgText(svg: string, name = 'frame.svg') {
  return designFromSvg(new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement as unknown as XmlNode, name);
}
export const designFromSvgFile = (file: string) => designFromSvgText(fs.readFileSync(file, 'utf8'), file);
