// THROWAWAY spike helper: does a token with only "File content: read-only" reach both
// Tier 1 endpoints the tool uses? Prints HTTP status codes only, never the token.
import dotenv from 'dotenv';
import { parseFigmaUrl } from '../src/lib/figma/url';

dotenv.config({ path: '.env.local' });

async function main() {
  const i = process.argv.indexOf('--url');
  const url = i >= 0 ? process.argv[i + 1] : undefined;
  const token = process.env.FIGMA_TOKEN;
  if (!url) throw new Error('Usage: spike-figma-scope --url <figma frame url>');
  if (!token) throw new Error('FIGMA_TOKEN is not set in .env.local');
  const { fileKey, nodeId } = parseFigmaUrl(url);
  const headers = { 'X-Figma-Token': token };
  const key = encodeURIComponent(fileKey);
  const id = encodeURIComponent(nodeId);
  const nodes = await fetch(`https://api.figma.com/v1/files/${key}/nodes?ids=${id}`, { headers });
  console.log(`GET /v1/files/:key/nodes → ${nodes.status}`);
  const images = await fetch(`https://api.figma.com/v1/images/${key}?ids=${id}&format=png&scale=1`, { headers });
  console.log(`GET /v1/images/:key → ${images.status}`);
  for (const r of [nodes, images]) {
    if (r.status === 429) console.log(`Retry-After: ${r.headers.get('retry-after')} s, plan tier: ${r.headers.get('x-figma-plan-tier')}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
