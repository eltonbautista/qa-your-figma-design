import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import type { Finding, QaResult } from '@/lib/types';

const SLUG = 'mainit-pa-fixture';
const result: QaResult = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), 'public/examples', SLUG, 'result.json'), 'utf8'),
);

const CATEGORY_LABELS: Record<string, string> = {
  color: 'Colour', typography: 'Typography', spacing: 'Spacing', position: 'Position',
  size: 'Size', radius: 'Radius', text: 'Text',
};

async function openResults(page: Page) {
  const res = await page.goto(`/results/${SLUG}`);
  expect(res?.status()).toBe(200);
}

test('home lists examples', async ({ page }) => {
  await page.goto('/');
  const link = page.locator(`a[href="/results/${SLUG}"]`);
  await expect(link).toBeVisible();
  await expect(link).toContainText(`${result.findings.length} findings`);
});

test('slider reveals', async ({ page }) => {
  await openResults(page);
  const range = page.getByRole('slider', { name: /reveal design/i });
  const top = page.getByTestId('top-image');
  await range.fill('0');
  await expect(top).toHaveCSS('clip-path', 'inset(0px 100% 0px 0px)');
  await range.fill('100');
  await expect(top).toHaveCSS('clip-path', 'inset(0px 0% 0px 0px)');
});

test('modes switch', async ({ page }) => {
  await openResults(page);
  const stage = page.getByTestId('stage');
  const src = (name: string) => stage.locator(`img[src*="${name}"]`);

  await page.getByRole('button', { name: 'Slider', exact: true }).click();
  await expect(src('figma.png')).toBeVisible();
  await expect(src('page.png')).toBeVisible();
  await expect(src('diff.png')).toHaveCount(0);

  await page.getByRole('button', { name: 'Overlay', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Overlay', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(src('figma.png')).toBeVisible();
  await expect(src('page.png')).toBeVisible();
  const opacity = await page.getByTestId('top-image').evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(opacity).toBeGreaterThan(0);
  expect(opacity).toBeLessThan(1);
  await expect(page.getByTestId('top-image')).toHaveCSS('clip-path', 'none');

  await page.getByRole('button', { name: 'Diff', exact: true }).click();
  await expect(src('diff.png')).toBeVisible();
  await expect(src('figma.png')).toHaveCount(0);
  await expect(src('page.png')).toHaveCount(0);
});

test('findings grouped', async ({ page }) => {
  await openResults(page);
  const list = page.getByRole('region', { name: 'Findings' });
  const categories = [...new Set(result.findings.map((f) => f.category))];
  for (const c of categories) {
    await expect(list.getByRole('heading', { name: new RegExp(`^${CATEGORY_LABELS[c]}`) })).toBeVisible();
  }
  const items = list.locator('[data-finding-id]:visible');
  expect(await items.count()).toBeGreaterThanOrEqual(7);
});

test('click highlights', async ({ page }) => {
  await openResults(page);
  const target = result.findings.find((f) => f.layerPath.endsWith('Footer › Legal'))!;
  expect(target).toBeTruthy();
  await page.locator(`[data-finding-id="${target.id}"] > button`).first().click();

  const highlight = page.getByTestId('highlight');
  await expect(highlight).toBeVisible();
  await expect(highlight).toBeInViewport();

  // Measure both rects in one frame: a smooth scroll may still be running.
  const [stage, box] = await page.evaluate(() =>
    ['stage', 'highlight'].map((id) => {
      const r = document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }),
  );
  const scale = stage.width / result.frame.width;
  const d = target.designBox;
  expect(Math.abs(box.x - (stage.x + d.x * scale))).toBeLessThanOrEqual(2);
  expect(Math.abs(box.y - (stage.y + d.y * scale))).toBeLessThanOrEqual(2);
  expect(Math.abs(box.width - d.w * scale)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.height - d.h * scale)).toBeLessThanOrEqual(2);
});

test('related collapsed', async ({ page }) => {
  await openResults(page);
  const step3 = result.findings.find(
    (f: Finding) => f.category === 'size' && f.layerPath.endsWith('Frame 47') && f.related.length > 0,
  )!;
  expect(step3).toBeTruthy();
  const item = page.locator(`[data-finding-id="${step3.id}"]`);
  const toggle = item.getByRole('button', { name: /related/i });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const firstRelated = page.locator(`[data-finding-id="${step3.related[0].id}"]`);
  await expect(firstRelated).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(firstRelated).toBeVisible();
});

test('unknown slug 404s', async ({ page }) => {
  const res = await page.goto('/results/does-not-exist');
  expect(res?.status()).toBe(404);
});

test('mobile: images above the list, no horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await openResults(page);
  const stage = (await page.getByTestId('stage').boundingBox())!;
  const list = (await page.getByRole('region', { name: 'Findings' }).boundingBox())!;
  expect(stage.y + stage.height).toBeLessThanOrEqual(list.y + 1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
