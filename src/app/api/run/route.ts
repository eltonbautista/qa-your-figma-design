import { parseFigmaUrl } from '@/lib/figma/url';

export const runtime = 'nodejs';

const SLUG = /^[a-z0-9-]{1,40}$/;

function fail(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request): Promise<Response> {
  if (process.env.QA_ALLOW_RUNS !== 'true') return fail(403, 'Runs are disabled on this deployment');

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return fail(400, 'Request body must be JSON');
  }
  const { figmaUrl, pageUrl, slug, ignore } = body;
  if (typeof figmaUrl !== 'string' || typeof pageUrl !== 'string' || typeof slug !== 'string') {
    return fail(400, 'figmaUrl, pageUrl and slug are required strings');
  }
  if (!SLUG.test(slug)) return fail(400, 'Invalid slug: use 1-40 lowercase letters, digits or hyphens');
  try {
    parseFigmaUrl(figmaUrl);
  } catch (e) {
    return fail(400, e instanceof Error ? e.message : 'Invalid Figma URL');
  }
  try {
    const u = new URL(pageUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error();
  } catch {
    return fail(400, 'Page URL must be a valid http(s) URL');
  }
  const ignoreList =
    typeof ignore === 'string'
      ? ignore.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  try {
    const { runQa } = await import('@/lib/pipeline');
    const result = await runQa({ slug, figmaUrl, pageUrl, ignore: ignoreList });
    return Response.json(result);
  } catch (e) {
    return fail(500, e instanceof Error ? e.message : 'Run failed');
  }
}
