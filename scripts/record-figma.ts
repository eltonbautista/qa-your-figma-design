import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { parseFigmaUrl } from '../src/lib/figma/url';
import { fetchFigmaNodes, fetchFigmaImage } from '../src/lib/figma/client';

dotenv.config({ path: '.env.local' });

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const url = arg('url');
  const outDir = arg('out-dir');
  const token = process.env.FIGMA_TOKEN;
  if (!url || !outDir) throw new Error('Usage: record-figma --url <figma url> --out-dir <dir> [--png]');
  if (!token) throw new Error('FIGMA_TOKEN is not set in .env.local');
  const { fileKey, nodeId } = parseFigmaUrl(url);
  fs.mkdirSync(outDir, { recursive: true });
  const raw = await fetchFigmaNodes(fileKey, nodeId, token);
  fs.writeFileSync(path.join(outDir, 'figma-nodes.json'), JSON.stringify(raw, null, 2) + '\n');
  console.log('wrote figma-nodes.json');
  if (process.argv.includes('--png')) {
    fs.writeFileSync(path.join(outDir, 'figma-frame.png'), await fetchFigmaImage(fileKey, nodeId, token));
    console.log('wrote figma-frame.png');
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : 'failed');
  process.exit(1);
});
