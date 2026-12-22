import type { Browser, Page } from 'playwright-core';
import type { PageElement } from '@/lib/types';
import { UserFacingError } from '@/lib/user-error';
import { collectElements, normalizeFamily } from './collect';
import { defaultLaunch, type Launch } from './launch';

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

export interface CaptureOptions {
  launch?: Launch;
  proxyServer?: string;
  navTimeoutMs?: number;
  /** How long to wait for the network to go quiet. Pages that poll never do, so this is not an error. */
  idleTimeoutMs?: number;
  maxScreenshotHeight?: number;
  /** Hard stop for the whole capture. Playwright's timeouts don't cover a script that never returns. */
  deadlineMs?: number;
  onStage?: (stage: 'opening' | 'loading' | 'reading') => void;
}

export interface Capture {
  screenshot: Buffer;
  elements: PageElement[];
  title: string;
  finalUrl: string;
}

/** Cookie banners from the common consent tools. They cover the page and are never in the design. */
const CONSENT = [
  '#onetrust-consent-sdk', '#CybotCookiebotDialog', '#CybotCookiebotDialogBodyUnderlay', '#usercentrics-root',
  '#usercentrics-cmp-ui', '#didomi-host', '#truste-consent-track', '.truste_box_overlay', '#cookie-law-info-bar',
  '.cky-consent-container', '.cky-overlay', '.cc-window', '#cookiescript_injected', '#iubenda-cs-banner',
  '.osano-cm-window', '#axeptio_overlay', '.fc-consent-root', '#cmpbox', '#cmpbox2', '#cc-main', '#klaro',
].join(',');

/** Scroll through the page once so lazy images load and scroll-in animations finish, then go back up. */
async function wakeLazyContent(page: Page, maxHeight: number): Promise<void> {
  await page.evaluate(async (max) => {
    const step = Math.max(200, window.innerHeight * 0.8);
    const end = Math.min(document.documentElement.scrollHeight, max);
    for (let y = 0; y < end; y += step) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, maxHeight);
}

/**
 * The window to open the page in: as wide as the frame, but only as tall as a real screen. Using the
 * frame's full height would stretch every `100vh` section to the height of the whole page.
 */
export function viewportFor(frame: { width: number; height: number }): { width: number; height: number } {
  const width = Math.round(frame.width);
  return { width, height: Math.min(Math.round(frame.height), width < 768 ? 844 : 900) };
}

export async function capturePage(
  url: string,
  viewport: { width: number; height: number },
  opts: CaptureOptions = {},
): Promise<Capture> {
  const { launch = defaultLaunch, proxyServer, navTimeoutMs = 30_000, idleTimeoutMs = 8_000, maxScreenshotHeight = 10_000, deadlineMs = 75_000, onStage } = opts;
  onStage?.('opening');
  const browser: Browser = await launch({ proxyServer });
  let expired = false;
  const deadline = setTimeout(() => {
    expired = true;
    void browser.close().catch(() => {});
  }, deadlineMs);
  try {
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 1,
      acceptDownloads: false,
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(navTimeoutMs);
    page.on('dialog', (d) => void d.dismiss().catch(() => {}));
    context.on('page', (p) => {
      if (p !== page) void p.close().catch(() => {});
    });

    onStage?.('loading');
    let response;
    try {
      response = await page.goto(url, { waitUntil: 'load', timeout: navTimeoutMs });
    } catch (e) {
      const timedOut = e instanceof Error && e.name === 'TimeoutError';
      throw new UserFacingError(
        timedOut
          ? `The page took longer than ${Math.round(navTimeoutMs / 1000)} seconds to load, so the check was stopped.`
          : 'The page could not be opened. Check that the link works in a private browser window.',
        422,
      );
    }
    const status = response?.status() ?? 200;
    if (status >= 400) {
      const why = status === 401 || status === 403 ? 'It may need a login, or it blocks automated visits.' : 'Check the link.';
      throw new UserFacingError(`The page answered with an error (HTTP ${status}). ${why}`, 422);
    }
    await page.waitForLoadState('networkidle', { timeout: idleTimeoutMs }).catch(() => {});
    await page.addStyleTag({ content: `${CONSENT}{display:none!important}` }).catch(() => {});
    await wakeLazyContent(page, maxScreenshotHeight);
    await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {});
    await Promise.race([page.evaluate(() => document.fonts.ready.then(() => undefined)), page.waitForTimeout(3_000)]);
    await page.waitForTimeout(200);

    onStage?.('reading');
    const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    const screenshot = await page.screenshot({
      fullPage: true,
      animations: 'disabled',
      // Always clip: a page can be far wider than the window as well as far taller.
      clip: { x: 0, y: 0, width: viewport.width, height: Math.max(1, Math.min(pageHeight, maxScreenshotHeight)) },
    });
    // Ship both functions as source so collectElements stays self-contained
    // and normalizeFamily keeps a single implementation.
    const elements = (await page.evaluate(buildEvaluateSource())) as PageElement[];
    return { screenshot, elements, title: await page.title(), finalUrl: page.url() };
  } catch (e) {
    if (expired) throw new UserFacingError('The page kept the browser busy for too long, so the check was stopped.', 422);
    throw e;
  } finally {
    clearTimeout(deadline);
    await browser.close().catch(() => {});
  }
}
