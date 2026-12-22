import { BASE_URL } from '../helpers/base-url';
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import { runQa } from '@/lib/pipeline';
import { MAINIT_IGNORE } from '@/lib/figma/normalize';
import { explainWithTemplates } from '@/lib/explain/templates';
import { CATEGORY, FIXTURE_DIR, expected, falsePositives, missingBugs } from '../helpers/answer-key';

test('answer key: all 7 bugs found, 0 false positives', async () => {
  test.setTimeout(120_000);
  // Guard against a vacuous pass: the key must list all 7 bugs, each with a category to check.
  expect(expected.bugs, 'expected.bugs').toHaveLength(7);
  for (const b of expected.bugs) expect(CATEGORY[b.id], `CATEGORY for bug ${b.id}`).toBeDefined();
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-answer-key-'));
  const figma = {
    raw: JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, 'figma-nodes.json'), 'utf8')),
    image: fs.readFileSync(path.join(FIXTURE_DIR, 'figma-frame.png')),
  };
  const result = await runQa({
    slug: 'mainit-pa',
    figmaUrl: `https://www.figma.com/design/${expected.figma.fileKey}/Mainit-Pa?node-id=1-198`,
    pageUrl: `${BASE_URL}/demo/mainit-pa`,
    figma,
    ignore: MAINIT_IGNORE,
    outDir,
    explain: async (f, t) => explainWithTemplates(f, t),
  });

  expect(missingBugs(result.findings), 'missing bugs').toEqual([]);
  expect(falsePositives(result.findings), 'false positives').toEqual([]);
  expect(result.explainedBy).toBe('template');
  const total = expected.bugs.length;
  console.log(`answer key: found ${total - missingBugs(result.findings).length}/${total}, FP ${falsePositives(result.findings).length}`);

  for (const f of ['result.json', 'figma.png', 'page.png', 'diff.png']) {
    expect(fs.existsSync(path.join(outDir, f)), f).toBe(true);
  }
  for (const f of ['figma.png', 'page.png', 'diff.png']) {
    const png = PNG.sync.read(fs.readFileSync(path.join(outDir, f)));
    expect([png.width, png.height], f).toEqual([1440, 2570]);
  }
  const json = JSON.parse(fs.readFileSync(path.join(outDir, 'result.json'), 'utf8'));
  expect(json.slug).toBe('mainit-pa');
  fs.rmSync(outDir, { recursive: true, force: true });
});
