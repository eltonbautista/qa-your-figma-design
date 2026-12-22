import fs from 'node:fs';
import path from 'node:path';
import { normalizeFigma } from '@/lib/figma/normalize';
import type { DesignSource } from '@/lib/types';

/** The demo's design, from recorded Figma data, in the shape an import produces. */
export function demoDesign(root = process.cwd()): DesignSource {
  const raw = JSON.parse(fs.readFileSync(path.join(root, 'fixtures/mainit-pa/figma-nodes.json'), 'utf8'));
  return {
    name: 'Mainit Pa! bakery page',
    origin: 'figma',
    figmaUrl: 'https://www.figma.com/design/EwUt6aOlPH32JWYOH5Xr6Z?node-id=1-198',
    ...normalizeFigma(raw, '1:198', []),
  };
}
