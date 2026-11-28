import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { runQa, type FigmaSource } from '../src/lib/pipeline';

dotenv.config({ path: '.env.local' });

async function main() {
  const { values } = parseArgs({
    options: {
      figma: { type: 'string' },
      page: { type: 'string' },
      slug: { type: 'string' },
      ignore: { type: 'string' },
      fixture: { type: 'string' },
      out: { type: 'string' },
    },
  });
  if (!values.figma || !values.page || !values.slug) {
    console.error('Usage: npm run qa -- --figma <url> --page <url> --slug <slug> [--ignore "A,B"] [--fixture <dir>] [--out <dir>]');
    process.exit(1);
  }
  let figma: FigmaSource | undefined;
  if (values.fixture) {
    figma = {
      raw: JSON.parse(fs.readFileSync(path.join(values.fixture, 'figma-nodes.json'), 'utf8')),
      image: fs.readFileSync(path.join(values.fixture, 'figma-frame.png')),
    };
  }
  const ignore = values.ignore?.split(',').map((s) => s.trim()).filter(Boolean);
  const outDir = values.out ?? path.join('public/examples', values.slug);
  const result = await runQa({
    slug: values.slug, figmaUrl: values.figma, pageUrl: values.page, figma, ignore, outDir: path.resolve(outDir),
  });

  const counts: Record<string, number> = {};
  for (const f of result.findings) counts[f.category] = (counts[f.category] ?? 0) + 1;
  console.log(result.summary);
  for (const [c, n] of Object.entries(counts)) console.log(`  ${c}: ${n}`);
  console.log(`Output: ${outDir}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
