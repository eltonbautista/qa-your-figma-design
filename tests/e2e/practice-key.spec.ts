import { BASE_URL } from '../helpers/base-url';
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runQa } from '@/lib/pipeline';
import { explainWithTemplates } from '@/lib/explain/templates';
import type { Category } from '@/lib/types';

const DIR = path.join(process.cwd(), 'fixtures/pricing-card');
const key = JSON.parse(fs.readFileSync(path.join(DIR, 'expected.json'), 'utf8')) as {
  figma: { fileKey: string; nodeId: string };
  bugs: { id: number; category: Category; nodeId: string; property: string }[];
};

test('practice key: all 4 page bugs found, 0 false positives', async () => {
  test.setTimeout(120_000);
  expect(key.bugs).toHaveLength(4);
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-practice-key-'));
  const result = await runQa({
    slug: 'pricing-card',
    figmaUrl: `https://www.figma.com/design/${key.figma.fileKey}/Untitled?node-id=${key.figma.nodeId.replace(':', '-')}`,
    pageUrl: `${BASE_URL}/demo/pricing-card`,
    figma: {
      raw: JSON.parse(fs.readFileSync(path.join(DIR, 'figma-nodes.json'), 'utf8')),
      image: fs.readFileSync(path.join(DIR, 'figma-frame.png')),
    },
    outDir,
    explain: async (f, t) => explainWithTemplates(f, t),
  });
  const top = result.findings;
  const missing = key.bugs.filter((b) => !top.some((f) => f.figmaNodeId === b.nodeId && f.category === b.category && f.property === b.property));
  const extra = top.filter((f) => !key.bugs.some((b) => b.nodeId === f.figmaNodeId && b.category === f.category && b.property === f.property));
  expect(missing.map((b) => b.id), 'missing bugs').toEqual([]);
  expect(extra.map((f) => `${f.id} ${f.design} → ${f.page}`), 'false positives').toEqual([]);
  console.log(`practice key: found ${key.bugs.length - missing.length}/${key.bugs.length}, FP ${extra.length}`);
  fs.rmSync(outDir, { recursive: true, force: true });
});
