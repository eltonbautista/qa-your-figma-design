import fs from 'node:fs';
import path from 'node:path';
import type { QaResult } from './types';

// Saved comparisons live in public/ so their images are served as static files
// next to result.json. These are read with fs at build time (generateStaticParams).
const EXAMPLES_DIR = path.join(process.cwd(), 'public/examples');
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/i;

function readResult(slug: string): QaResult | null {
  if (!SLUG_RE.test(slug)) return null;
  const file = path.join(EXAMPLES_DIR, slug, 'result.json');
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as QaResult;
  } catch {
    return null;
  }
}

/** All saved results, newest first. */
export function listExamples(): QaResult[] {
  if (!fs.existsSync(EXAMPLES_DIR)) return [];
  return fs
    .readdirSync(EXAMPLES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => readResult(d.name))
    .filter((r): r is QaResult => r !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getExample(slug: string): QaResult | null {
  return readResult(slug);
}

/** Public URL of one of a result's images. */
export function exampleImage(slug: string, name: 'figma' | 'page' | 'diff'): string {
  return `/examples/${slug}/${name}.png`;
}
