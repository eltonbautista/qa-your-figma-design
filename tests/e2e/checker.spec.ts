import { BASE_URL } from '../helpers/base-url';
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';

const SVG = 'fixtures/mainit-pa/figma-frame.svg';
const PNG = 'fixtures/mainit-pa/figma-frame.png';
const DEMO = `${BASE_URL}/demo/mainit-pa`;

const upload = async (page: Page, files: Parameters<ReturnType<Page['locator']>['setInputFiles']>[0]) => {
  await page.getByRole('button', { name: 'Upload or paste' }).click();
  await page.locator('input[type=file]').setInputFiles(files);
};
// Each test is its own visitor, so they don't share a rate limit. (Vercel overwrites this header.)
test.beforeEach(({ page }, info) => page.setExtraHTTPHeaders({ 'x-real-ip': `test-${info.testId}-${Date.now()}` }));
const check = (page: Page) => page.getByRole('button', { name: 'Check my page' }).click();

test('demo: one click from home to seven planted mistakes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /planted mistakes/ }).click();
  await expect(page.getByRole('heading', { name: /differences found/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('44 of 44 pieces of text')).toBeVisible();
  for (const layer of ['Button/Primary', 'Cards', 'Title', 'ProductCard', 'Frame 12', 'Legal', 'Delivery areas']) {
    await expect(page.locator('[data-finding-id]', { hasText: layer }).first()).toBeVisible();
  }
  await page.getByRole('button', { name: 'Diff', exact: true }).click();
  await expect(page.getByAltText(/Pixel difference/)).toBeVisible();
});

test('upload an SVG, check, check again, download the report', async ({ page }) => {
  await page.goto('/check');
  await upload(page, [SVG, PNG]); // same name, so the PNG becomes the SVG's picture
  await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(1);
  await page.getByLabel('Link to the page').fill(DEMO);
  await check(page);
  await expect(page.getByRole('heading', { name: /differences found/ })).toBeVisible({ timeout: 30_000 });

  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByRole('button', { name: 'Check again' })).toBeEnabled({ timeout: 30_000 });

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download report' }).click()]);
  expect(file.suggestedFilename()).toBe('design-check-desktop-1440.html');
  const html = fs.readFileSync(await file.path(), 'utf8');
  expect(html).toContain('#5B2A87');
  expect(html).toContain('data:image/png;base64,');
});

test('a PNG alone is compared by eye, never called a pass', async ({ page }) => {
  await page.goto('/check');
  await upload(page, PNG);
  await page.getByLabel('Link to the page').fill(DEMO);
  await check(page);
  await expect(page.getByRole('heading', { name: 'Compare the pictures' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('No differences found')).toHaveCount(0);
});

test('the wrong page is called out instead of listing nonsense', async ({ page }) => {
  await page.goto('/check');
  await upload(page, SVG);
  await page.getByLabel('Link to the page').fill(`${BASE_URL}/demo/pricing-card`);
  await check(page);
  await expect(page.getByRole('heading', { name: /doesn’t look like the same screen/ })).toBeVisible({ timeout: 30_000 });
});

test('pasted SVG code, outlined text, .fig files and missing fields get useful answers', async ({ page }) => {
  await page.goto('/check');
  const paste = (type: string, data: string) => page.evaluate(([t, d]) => {
    const dt = new DataTransfer();
    dt.setData(t, d);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [type, data]);

  await check(page);
  await expect(page.getByText('Add a design first')).toBeVisible();
  await paste('text/html', '<span data-buffer="<!--(figma)xyz(/figma)-->"></span>');
  await expect(page.getByText(/choose “Copy\/Paste as”/)).toBeVisible();
  await paste('text/plain', '<svg width="1440" height="900" viewBox="0 0 1440 900"><path d="M0 0"/></svg>');
  await expect(page.getByText(/untick “Outline text”/)).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'site.fig', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
  await expect(page.getByText(/private format that only Figma can open/)).toBeVisible();
  await paste('text/plain', fs.readFileSync(SVG, 'utf8'));
  await expect(page.getByRole('button', { name: 'Remove Desktop / 1440' })).toBeVisible();
  await check(page);
  await expect(page.getByText('Add the link to your website')).toBeVisible();
});

test('Figma link: pick frames from a whole file', async ({ page }) => {
  const design = JSON.parse(fs.readFileSync('public/examples/mainit-pa-fixture/design.json', 'utf8'));
  const image = fs.readFileSync(PNG).toString('base64');
  await page.route('/api/figma', async (route) => {
    const { nodeIds } = route.request().postDataJSON();
    const line = nodeIds
      ? nodeIds.map((id: string) => JSON.stringify({ type: 'design', id, design: { ...design, name: `Screen ${id}` }, image })).join('\n')
      : JSON.stringify({ type: 'frames', file: 'Shop', frames: [
        { id: '1:1', name: 'Home', page: 'Desktop', width: 1440, height: 2570 },
        { id: '1:2', name: 'Icon', page: 'Desktop', width: 24, height: 24 },
        { id: '1:3', name: 'About', page: 'Mobile', width: 390, height: 1800 },
      ] });
    await route.fulfill({ contentType: 'application/x-ndjson', body: line + '\n' });
  });
  await page.goto('/check');
  await page.getByLabel('Link to a file or frame').fill('https://www.figma.com/design/abc/Shop');
  await page.getByLabel('Figma access token').fill('figd_test');
  await page.getByRole('button', { name: 'Import design' }).click();
  await expect(page.getByLabel(/Icon/)).toBeDisabled();
  await page.getByLabel(/Home/).check();
  await page.getByLabel(/About/).check();
  await page.getByRole('button', { name: 'Import 2 screens' }).click();
  await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(2);
  await page.getByLabel('Link to the page').fill(DEMO);
  await page.getByLabel('These designs are different pages').check();
  await page.getByLabel('Link for “Screen 1:3”').fill(`${BASE_URL}/demo/pricing-card`);
  await check(page);
  const tabs = page.getByRole('group', { name: 'Checked designs' });
  await expect(tabs.getByRole('button')).toHaveCount(2, { timeout: 40_000 });
  await tabs.getByRole('button', { name: 'Screen 1:3' }).click();
  await expect(page.getByRole('heading', { name: /doesn’t look like the same screen/ })).toBeVisible();
});

for (const path of ['/', '/check']) {
  test(`mobile ${path}: no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(path);
    if (path === '/check') await upload(page, SVG);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
}
