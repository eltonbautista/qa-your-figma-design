import { chromium } from '@playwright/test';
import type { PageElement } from '@/lib/types';
import { collectElements, normalizeFamily } from './collect';

/**
 * Source evaluated in the browser. tsx/esbuild (keepNames) wraps named inner
 * functions in __name(...), which doesn't exist in the page, so shim it.
 */
export function buildEvaluateSource(
  collect: (n: (l: string) => string) => unknown = collectElements,
  normalize: (l: string) => string = normalizeFamily,
): string {
  return `(() => { var __name = (f) => f; return (${collect.toString()})(${normalize.toString()}); })()`;
}

export async function capturePage(
  url: string,
  viewport: { width: number; height: number },
): Promise<{ screenshot: Buffer; elements: PageElement[] }> {
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const screenshot = await page.screenshot({ fullPage: true });
    // Ship both functions as source so collectElements stays self-contained
    // and normalizeFamily keeps a single implementation.
    const elements = (await page.evaluate(buildEvaluateSource())) as PageElement[];
    return { screenshot, elements };
  } finally {
    await browser.close();
  }
}
