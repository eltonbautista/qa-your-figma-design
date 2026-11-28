/**
 * Exports the Mainit Pa! illustration layers (the subtrees the QA tool ignores) as SVG files
 * into public/demo/mainit-pa/. Run once: `npx tsx scripts/export-art.ts`.
 */
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fetchFigmaImage } from '../src/lib/figma/client';

dotenv.config({ path: '.env.local' });

const FILE_KEY = 'EwUt6aOlPH32JWYOH5Xr6Z';
const OUT_DIR = path.join('public', 'demo', 'mainit-pa');

// Node IDs come from fixtures/mainit-pa/figma-nodes.json (frame 1:198).
const ART: { file: string; nodeId: string }[] = [
  { file: 'sun-mark.svg', nodeId: '1:201' },
  { file: 'hero-illustration.svg', nodeId: '1:226' },
  { file: 'banig-divider.svg', nodeId: '1:266' },
  { file: 'art-pandesal.svg', nodeId: 'I1:345;1:137' }, // visible Art/* in card 1
  { file: 'art-ube-cheese.svg', nodeId: 'I1:408;1:165' }, // visible Art/* in card 2
  { file: 'art-ensaymada.svg', nodeId: '1:573' }, // visible Art/* in card 3
];

async function main() {
  const token = process.env.FIGMA_TOKEN;
  if (!token) throw new Error('FIGMA_TOKEN is not set in .env.local');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const { file, nodeId } of ART) {
    const svg = await fetchFigmaImage(FILE_KEY, nodeId, token, 'svg');
    fs.writeFileSync(path.join(OUT_DIR, file), svg);
    console.log(`wrote ${file} (${svg.length} bytes)`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'failed');
  process.exit(1);
});
