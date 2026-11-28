import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const runQa = vi.fn();
vi.mock('@/lib/pipeline', () => ({ runQa }));

const FIGMA = 'https://www.figma.com/design/abc123/File?node-id=1-2';

function req(body: unknown) {
  return new Request('http://localhost/api/run', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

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

  it('500 with message when runQa throws', async () => {
    runQa.mockRejectedValue(new Error('FIGMA_TOKEN is not set'));
    const { POST } = await import('@/app/api/run/route');
    const res = await POST(req({ figmaUrl: FIGMA, pageUrl: 'http://localhost:3000', slug: 'ok' }));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('FIGMA_TOKEN is not set');
  });
});
