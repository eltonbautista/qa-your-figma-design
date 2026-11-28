import fs from 'node:fs';
import path from 'node:path';
import { parseFigmaUrl } from '@/lib/figma/url';
import { fetchFigmaNodes, fetchFigmaImage } from '@/lib/figma/client';
import { normalizeFigma } from '@/lib/figma/normalize';
import { capturePage } from '@/lib/page/capture';
import { pairElements } from '@/lib/compare/pair';
import { compareElements } from '@/lib/compare/rules';
import { suppressKnockOn } from '@/lib/compare/suppress';
import { fitToSize, pixelDiff } from '@/lib/diff';
import { explainWithTemplates } from '@/lib/explain/templates';
import type { Finding, QaResult, Token } from '@/lib/types';

export type FigmaSource = { raw: unknown; image: Buffer };
export type ExplainFn = (
  findings: Finding[],
  tokens: Token[],
) => Promise<{ findings: Finding[]; summary: string; explainedBy: 'claude' | 'template' }>;

export interface RunQaOptions {
  slug: string;
  figmaUrl: string;
  pageUrl: string;
  figma?: FigmaSource;
  ignore?: string[];
  outDir?: string;
  explain?: ExplainFn;
}

export async function runQa(opts: RunQaOptions): Promise<QaResult> {
  if (!/^[a-z0-9-]{1,40}$/.test(opts.slug)) {
    throw new Error('Invalid slug: use 1-40 lowercase letters, digits or hyphens');
  }
  const { fileKey, nodeId } = parseFigmaUrl(opts.figmaUrl);

  let figma = opts.figma;
  if (!figma) {
    const token = process.env.FIGMA_TOKEN;
    if (!token) throw new Error('FIGMA_TOKEN is not set: add it to .env.local to fetch from Figma');
    const [raw, image] = await Promise.all([
      fetchFigmaNodes(fileKey, nodeId, token),
      fetchFigmaImage(fileKey, nodeId, token, 'png'),
    ]);
    figma = { raw, image };
  }

  const { frame, elements: design, tokens } = normalizeFigma(figma.raw, nodeId, opts.ignore ?? []);
  const width = Math.round(frame.width);
  const height = Math.round(frame.height);
  const { screenshot, elements: page } = await capturePage(opts.pageUrl, { width, height });

  const figmaPng = fitToSize(figma.image, width, height);
  const pagePng = fitToSize(screenshot, width, height);

  const { pairs, unpaired } = pairElements(design, page);
  const raw = compareElements(design, page, pairs, tokens);
  const top = suppressKnockOn(raw, design);
  const { diff } = pixelDiff(figmaPng, pagePng);

  const explain = opts.explain ?? (async (f: Finding[]) => explainWithTemplates(f));
  const explained = await explain(top, tokens);

  const result: QaResult = {
    slug: opts.slug,
    figmaUrl: opts.figmaUrl,
    pageUrl: opts.pageUrl,
    createdAt: new Date().toISOString(),
    frame: { width, height },
    findings: explained.findings,
    unpaired,
    summary: explained.summary,
    explainedBy: explained.explainedBy,
  };

  const outDir = opts.outDir ?? path.join(process.cwd(), 'public/examples', opts.slug);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'figma.png'), figmaPng);
  fs.writeFileSync(path.join(outDir, 'page.png'), pagePng);
  fs.writeFileSync(path.join(outDir, 'diff.png'), diff);
  return result;
}
