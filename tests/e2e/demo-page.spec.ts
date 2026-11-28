import { test, expect, type Page } from '@playwright/test';

test.use({ viewport: { width: 1440, height: 2570 } });

test.beforeEach(async ({ page }) => {
  const res = await page.goto('/demo/mainit-pa');
  expect(res?.status()).toBe(200);
  await page.evaluate(() => document.fonts.ready);
});

async function box(page: Page, selector: string, nth = 0) {
  const b = await page.locator(selector).nth(nth).boundingBox();
  if (!b) throw new Error(`no box for ${selector} #${nth}`);
  return b;
}

test('primary buttons use Ube/700', async ({ page }) => {
  const buttons = page.getByText('Start my suki plan', { exact: true });
  await expect(buttons).toHaveCount(2);
  for (const b of await buttons.all()) {
    await expect(b).toHaveCSS('background-color', 'rgb(90, 42, 134)');
  }
});

test('card gap is 24', async ({ page }) => {
  const first = await box(page, '[data-qa="product-card"]', 0);
  const second = await box(page, '[data-qa="product-card"]', 1);
  expect(Math.abs(second.x - (first.x + first.width) - 24)).toBeLessThanOrEqual(0.5);
});

test('card titles are 22px / 600', async ({ page }) => {
  const titles = page.locator('[data-qa="product-card"] h3');
  await expect(titles).toHaveCount(3);
  for (const t of await titles.all()) {
    await expect(t).toHaveCSS('font-size', '22px');
    await expect(t).toHaveCSS('font-weight', '600');
  }
});

test('cards radius 20', async ({ page }) => {
  const cards = page.locator('[data-qa="product-card"]');
  await expect(cards).toHaveCount(3);
  for (const c of await cards.all()) await expect(c).toHaveCSS('border-radius', '20px');
});

test('step badges at 32,32 and steps equal width', async ({ page }) => {
  const steps = page.locator('[data-qa="step"]');
  await expect(steps).toHaveCount(3);
  const widths: number[] = [];
  for (let i = 0; i < 3; i++) {
    const s = await box(page, '[data-qa="step"]', i);
    const b = await box(page, '[data-qa="step-badge"]', i);
    expect(Math.abs(b.x - s.x - 32)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(b.y - s.y - 32)).toBeLessThanOrEqual(0.5);
    widths.push(s.width);
  }
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(0.5);
});

test('legal text is Ink/600', async ({ page }) => {
  await expect(page.getByText(/© 2026 Mainit Pa! Bakehouse/)).toHaveCSS('color', 'rgb(107, 90, 75)');
});

test('nav link not truncated', async ({ page }) => {
  const link = page.getByText('Delivery areas', { exact: true });
  const { sw, cw } = await link.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
  expect(sw).toBeLessThanOrEqual(cw);
});

test('fonts loaded', async ({ page }) => {
  const r = await page.evaluate(async () => {
    await document.fonts.ready;
    const fams = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
    return { status: document.fonts.status, fams };
  });
  expect(r.status).toBe('loaded');
  expect(r.fams.some((f) => f.includes('Fraunces'))).toBe(true);
  expect(r.fams.some((f) => f.includes('Bricolage'))).toBe(true);
});
