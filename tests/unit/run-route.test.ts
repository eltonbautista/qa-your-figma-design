import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const runQa = vi.fn();
vi.mock('@/lib/pipeline', () => ({ runQa }));

const FIGMA = 'https://www.figma.com/design/abc123/File?node-id=1-2';

function req(body: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }) {
  return new Request('http://localhost:3000/api/run', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}
const OK = { figmaUrl: FIGMA, pageUrl: 'http://localhost:3000', slug: 'ok' };

describe('POST /api/run', () => {
  beforeEach(() => {
    runQa.mockReset();
    runQa.mockResolvedValue({ slug: 'ok', findings: [] });
    process.env.QA_ALLOW_RUNS = 'true';
  });
  afterEach(() => {
    delete process.env.QA_ALLOW_RUNS;
  });

  it('403 when QA_ALLOW_RUNS unset', async () => {
    delete process.env.QA_ALLOW_RUNS;
    const { POST } = await import('@/app/api/run/route');
    const res = await POST(req({ figmaUrl: FIGMA, pageUrl: 'http://localhost:3000', slug: 'ok' }));
    expect(res.status).toBe(403);
    expect(runQa).not.toHaveBeenCalled();
  });

  it('400 on bad figma url with the parser message', async () => {
    const { POST } = await import('@/app/api/run/route');
    const res = await POST(req({ figmaUrl: 'https://example.com/x', pageUrl: 'http://localhost:3000', slug: 'ok' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Not a figma.com URL');
  });

  it("400 on slug '../x'", async () => {
    const { POST } = await import('@/app/api/run/route');
    const res = await POST(req({ figmaUrl: FIGMA, pageUrl: 'http://localhost:3000', slug: '../x' }));
    expect(res.status).toBe(400);
    expect(runQa).not.toHaveBeenCalled();
  });

  it('400 on bad page url', async () => {
    const { POST } = await import('@/app/api/run/route');
    const res = await POST(req({ figmaUrl: FIGMA, pageUrl: 'nope', slug: 'ok' }));
    expect(res.status).toBe(400);
  });

  it('200 passes args to runQa', async () => {
    const { POST } = await import('@/app/api/run/route');
    const res = await POST(req({ figmaUrl: FIGMA, pageUrl: 'http://localhost:3000/x', slug: 'ok', ignore: 'Logo, Hero ' }));
    expect(res.status).toBe(200);
    expect(runQa).toHaveBeenCalledWith({
      slug: 'ok',
      figmaUrl: FIGMA,
      pageUrl: 'http://localhost:3000/x',
      ignore: ['Logo', 'Hero'],
    });
  });

  it('400 on a null or non-object JSON body', async () => {
    const { POST } = await import('@/app/api/run/route');
    for (const body of ['null', '42', '"x"', '[]']) {
      const res = await POST(req(body));
      expect(res.status, body).toBe(400);
    }
    expect(runQa).not.toHaveBeenCalled();
  });

  it('400 on invalid JSON', async () => {
    const { POST } = await import('@/app/api/run/route');
    const res = await POST(req('{nope'));
    expect(res.status).toBe(400);
  });

  it('415 without content-type application/json', async () => {
    const { POST } = await import('@/app/api/run/route');
    for (const headers of [{ 'content-type': 'text/plain' }, {} as Record<string, string>]) {
      const res = await POST(req(OK, headers));
      expect(res.status).toBe(415);
    }
    expect(runQa).not.toHaveBeenCalled();
  });

  it('accepts application/json with a charset', async () => {
    const { POST } = await import('@/app/api/run/route');
    const res = await POST(req(OK, { 'content-type': 'application/json; charset=utf-8' }));
    expect(res.status).toBe(200);
  });

  it('403 when Origin does not match the host', async () => {
    const { POST } = await import('@/app/api/run/route');
    for (const origin of ['https://evil.example', 'http://localhost:4000', 'null']) {
      const res = await POST(req(OK, { 'content-type': 'application/json', origin }));
      expect(res.status, origin).toBe(403);
    }
    // cross-site text/plain POST (no preflight) is also blocked
    const res = await POST(req(OK, { 'content-type': 'text/plain', origin: 'https://evil.example' }));
    expect(res.status).toBe(403);
    expect(runQa).not.toHaveBeenCalled();
  });

  it('200 when Origin matches the host', async () => {
    const { POST } = await import('@/app/api/run/route');
    const res = await POST(req(OK, { 'content-type': 'application/json', origin: 'http://localhost:3000' }));
    expect(res.status).toBe(200);
  });

  it('QA_ALLOW_RUNS is checked first', async () => {
    delete process.env.QA_ALLOW_RUNS;
    const { POST } = await import('@/app/api/run/route');
    const res = await POST(req('null', { 'content-type': 'text/plain' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/disabled/);
  });

  it('500 with message when runQa throws', async () => {
    runQa.mockRejectedValue(new Error('FIGMA_TOKEN is not set'));
    const { POST } = await import('@/app/api/run/route');
    const res = await POST(req({ figmaUrl: FIGMA, pageUrl: 'http://localhost:3000', slug: 'ok' }));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('FIGMA_TOKEN is not set');
  });
});
