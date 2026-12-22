import { applyIgnore, checkDesign } from '@/lib/check';
import { parseDesign } from '@/lib/design/parse';
import { explainWithTemplates } from '@/lib/explain/templates';
import { errorResponse, ndjson, readJson } from '@/lib/http';
import { clientKey, RateLimiter, Slots } from '@/lib/limits';
import { capturePage, viewportFor } from '@/lib/page/capture';
import { allowPrivateTargets, checkPageUrl } from '@/lib/safety/address';
import { startGuardProxy, type GuardProxy } from '@/lib/safety/proxy';
import { UserFacingError } from '@/lib/user-error';
import type { QaResult } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 120;

/** Vercel refuses request bodies over 4.5 MB before they get here. */
const MAX_BODY = 4_400_000;
const limiter = new RateLimiter({ max: 12, windowMs: 10 * 60_000 });
const slots = new Slots(2);

/** `demo` stands for this site's own demo page, so the visitor never supplies that address. */
function resolveTarget(pageUrl: string, request: Request): { url: string; trusted: boolean } {
  if (pageUrl !== 'demo') return { url: pageUrl, trusted: false };
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (process.env.VERCEL && production) return { url: `https://${production}/demo/mainit-pa`, trusted: false };
  const host = request.headers.get('host') ?? '';
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return { url: `${local ? 'http' : 'https'}://${host}/demo/mainit-pa`, trusted: local && !process.env.VERCEL };
}

/** Compares a design (already imported in the browser) with a live page. Never sees a Figma token. */
export async function POST(request: Request): Promise<Response> {
  try {
    const body = await readJson(request, MAX_BODY);
    if (typeof body.pageUrl !== 'string' || body.pageUrl.length > 2000) throw new UserFacingError('Add the link to your website');
    const design = parseDesign(body.design);
    const ignore = Array.isArray(body.ignore)
      ? body.ignore.filter((s): s is string => typeof s === 'string' && s.trim() !== '').slice(0, 50).map((s) => s.trim().slice(0, 100))
      : [];
    limiter.take(clientKey(request.headers));
    const target = resolveTarget(body.pageUrl.trim(), request);
    const allowPrivate = target.trusted || allowPrivateTargets();
    const checked = await checkPageUrl(target.url, { allowPrivate });
    if (!checked.ok) throw new UserFacingError(checked.reason);

    return ndjson(async (send, gone) => {
      const release = await slots.take(30_000, () => send({ type: 'stage', stage: 'waiting' }));
      let proxy: GuardProxy | null = null;
      try {
        if (gone.aborted) return;
        if (!allowPrivate) proxy = await startGuardProxy();
        const capture = await capturePage(checked.url.href, viewportFor(design.frame), {
          proxyServer: proxy?.server,
          signal: gone,
          onStage: (stage) => send({ type: 'stage', stage }),
        });
        send({ type: 'stage', stage: 'comparing' });
        const { findings, unpaired, coverage } = checkDesign({ ...design, elements: applyIgnore(design.elements, ignore) }, capture.elements);
        const explained = explainWithTemplates(findings, design.tokens);
        const result: QaResult = {
          slug: 'check',
          name: design.name,
          origin: design.origin,
          figmaUrl: design.figmaUrl ?? '',
          pageUrl: checked.url.href,
          createdAt: new Date().toISOString(),
          frame: { width: Math.round(design.frame.width), height: Math.round(design.frame.height) },
          findings: explained.findings,
          unpaired,
          coverage,
          summary: explained.summary,
          explainedBy: 'template',
        };
        send({ type: 'result', result, screenshot: capture.screenshot.toString('base64') });
      } finally {
        release();
        await proxy?.close();
      }
    }, 'check');
  } catch (e) {
    return errorResponse(e, 'check');
  }
}
