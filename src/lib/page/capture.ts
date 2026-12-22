import type { Browser, Page } from 'playwright-core';
import type { PageElement } from '@/lib/types';
import { UserFacingError } from '@/lib/user-error';
import { collectElements, normalizeFamily } from './collect';
import { parsePage } from './parse';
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

/** Also the tallest design accepted, so a design never runs past the end of the screenshot. */
export const MAX_PAGE_HEIGHT = 12_000;

export interface CaptureOptions {
  /** Closes the browser early, for a visitor who left. */
  signal?: AbortSignal;
  launch?: Launch;
  proxyServer?: string;
  navTimeoutMs?: number;
  /** How long to wait for the network to go quiet. Pages that poll never do, so this is not an error. */
  idleTimeoutMs?: number;
  maxScreenshotHeight?: number;
  /** Hard stop for the whole capture, including starting the browser. Playwright's timeouts don't cover a script that never returns. */
  deadlineMs?: number;
  /** How long to wait for the browser to close before answering without it. */
  closeMs?: number;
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

/**
 * Runs the measuring script in an isolated world: same document, but its own copy of every built-in.
 * The page can't change what `Array.push` or `getComputedStyle` do there to feed us made-up data.
 */
async function readElements(page: Page): Promise<PageElement[]> {
  const cdp = await page.context().newCDPSession(page);
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { executionContextId } = await cdp.send('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'measure' });
  const { result, exceptionDetails } = await cdp.send('Runtime.evaluate', {
    // Ship both functions as source so collectElements stays self-contained
    // and normalizeFamily keeps a single implementation.
    expression: buildEvaluateSource(),
    contextId: executionContextId,
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error(`measuring failed: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
  return parsePage(result.value);
}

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

/**
 * Opens the page and measures it, and always settles soon after `deadlineMs`. The deadline is raced
 * against the work, not just used to close the browser, because a stuck browser can ignore that too.
 */
export async function capturePage(
  url: string,
  viewport: { width: number; height: number },
  opts: CaptureOptions = {},
): Promise<Capture> {
  const { launch = defaultLaunch, proxyServer, deadlineMs = 75_000, closeMs = 5_000, onStage, signal } = opts;
  onStage?.('opening');
  const launching = launch({ proxyServer });
  const close = () => launching.then((browser) => browser.close()).catch(() => {});
  const leave = () => void close();
  if (signal?.aborted) leave();
  signal?.addEventListener('abort', leave, { once: true });
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new UserFacingError('The page kept the browser busy for too long, so the check was stopped.', 422)), deadlineMs);
  });
  try {
    return await Promise.race([launching.then((browser) => readPage(browser, url, viewport, opts)), deadline]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', leave);
    await Promise.race([close(), new Promise((done) => setTimeout(done, closeMs).unref())]);
  }
}

async function readPage(
  browser: Browser,
  url: string,
  viewport: { width: number; height: number },
  { navTimeoutMs = 30_000, idleTimeoutMs = 8_000, maxScreenshotHeight = MAX_PAGE_HEIGHT, onStage }: CaptureOptions,
): Promise<Capture> {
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
  const elements = await readElements(page);
  return { screenshot, elements, title: await page.title(), finalUrl: page.url() };
}
