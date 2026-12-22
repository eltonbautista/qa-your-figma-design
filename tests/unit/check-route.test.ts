import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDesign } from '@/lib/demo';
import { parseDesign } from '@/lib/design/parse';
import { RateLimiter, Slots } from '@/lib/limits';
import { buildReport } from '@/lib/report';
import type { QaResult } from '@/lib/types';

const capturePage = vi.fn();
vi.mock('@/lib/page/capture', async (original) => ({ ...(await original<object>()), capturePage }));

const design = demoDesign();
beforeEach(() => {
  vi.resetModules();
  capturePage.mockReset();
  capturePage.mockResolvedValue({ screenshot: Buffer.from('png'), elements: [], title: '', finalUrl: '' });
});
afterEach(() => {
  delete process.env.VERCEL;
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
});

async function post(body: unknown, headers: Record<string, string> = {}) {
  const { POST } = await import('@/app/api/check/route');
  const res = await POST(new Request('http://localhost:3000/api/check', {
    method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost:3000', ...headers }, body: JSON.stringify(body),
  }));
  return { status: res.status, lines: (await res.text()).trim().split('\n').map((l) => JSON.parse(l)) };
}

describe('POST /api/check', () => {
  it.each(['http://localhost:3000/', 'http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'file:///etc/passwd', 'nope'])(
    'refuses %s', async (pageUrl) => {
      expect((await post({ design, pageUrl })).status).toBe(400);
      expect(capturePage).not.toHaveBeenCalled();
    });

  it('opens a public page through the guard proxy', async () => {
    const { status, lines } = await post({ design, pageUrl: 'http://8.8.8.8/' });
    expect(status).toBe(200);
    expect(lines.at(-1)).toMatchObject({ type: 'result', result: { origin: 'figma', coverage: { matchedText: 0 } } });
    expect(capturePage.mock.calls[0][2].proxyServer).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(capturePage.mock.calls[0][1]).toEqual({ width: 1440, height: 900 });
  });

  it('a forged Host header cannot turn the demo into a private request', async () => {
    expect((await post({ design, pageUrl: 'demo' }, { host: '169.254.169.254' })).status).toBe(400);
    expect((await post({ design, pageUrl: 'demo' }, { host: '10.0.0.1' })).status).toBe(400);
    process.env.VERCEL = '1';
    process.env.VERCEL_PROJECT_PRODUCTION_URL = '8.8.8.8';
    await post({ design, pageUrl: 'demo' }, { host: 'localhost' });
    expect(capturePage.mock.calls[0][0]).toBe('https://8.8.8.8/demo/mainit-pa');
    expect(capturePage.mock.calls[0][2].proxyServer).toBeDefined();
  });

  it('hides unexpected errors', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    capturePage.mockRejectedValue(new Error('/var/task/secret/path exploded'));
    const { lines } = await post({ design, pageUrl: 'http://8.8.8.8/' });
    expect(lines.at(-1)).toEqual({ type: 'error', message: 'Something went wrong on our side. Try again in a minute.' });
  });

  it('limits one visitor without affecting another, and frees its slot each time', async () => {
    const from = (ip: string) => post({ design, pageUrl: 'http://8.8.8.8/' }, { 'x-real-ip': ip });
    for (let i = 0; i < 12; i++) expect((await from('1.1.1.1')).status).toBe(200);
    expect((await from('1.1.1.1')).status).toBe(429);
    expect((await from('2.2.2.2')).status).toBe(200);
  });
});

describe('parseDesign', () => {
  const root = { id: 'r', name: 'r', path: 'r', type: 'FRAME', parentId: null, childIds: [], box: { x: 0, y: 0, w: 1, h: 1 }, ignored: false, fixedWidth: true, fixedHeight: true };
  const make = (o: object) => ({ name: 'x', origin: 'svg', frame: { width: 1440, height: 900 }, elements: [root], tokens: [], ...o });

  it('accepts what the importers produce, unchanged', () => expect(parseDesign(JSON.parse(JSON.stringify(design)))).toEqual(design));
  it('drops links that are not Figma', () => {
    expect(parseDesign(make({ figmaUrl: 'javascript:alert(1)' })).figmaUrl).toBeUndefined();
    expect(parseDesign(make({ figmaUrl: 'https://figma.com.evil.example/' })).figmaUrl).toBeUndefined();
  });
  it('drops unknown fields', () => expect(parseDesign(make({ elements: [{ ...root, evil: 1 }] })).elements[0]).not.toHaveProperty('evil'));
  it.each([
    ['a loop', { elements: [{ ...root, parentId: 'r' }] }],
    ['a child that is its own ancestor', { elements: [{ ...root, childIds: ['r'] }] }],
    ['a missing child', { elements: [{ ...root, childIds: ['zz'] }] }],
    ['layers sharing a child', { elements: [{ ...root, childIds: ['a', 'b'] }, { ...root, id: 'a', parentId: 'r', childIds: ['b'] }, { ...root, id: 'b', parentId: 'r' }] }],
    ['duplicate ids', { elements: [root, root] }],
    ['a non-number', { elements: [{ ...root, box: { x: 'a', y: 0, w: 1, h: 1 } }] }],
    ['a tiny frame', { frame: { width: 24, height: 24 } }],
    ['a giant frame', { frame: { width: 1440, height: 1e6 } }],
    ['too many layers', { elements: Array(7000).fill(root) }],
    ['nothing', null],
  ])('refuses %s', (_, o) => expect(() => parseDesign(o && make(o))).toThrow());
});

it('limiter window slides', () => {
  let t = 0;
  const l = new RateLimiter({ max: 1, windowMs: 60_000 }, () => t);
  l.take('a');
  expect(() => l.take('a')).toThrow(/about 1 minute\./);
  t = 60_001;
  l.take('a');
});
describe('slots', () => {
  it('free once even if released twice', async () => {
    const s = new Slots(1);
    const release = await s.take();
    await expect(s.take()).rejects.toThrow(/busy/);
    release();
    release();
    await s.take();
    await expect(s.take()).rejects.toThrow(/busy/);
  });
  it('hand over in order, and time out', async () => {
    const s = new Slots(1);
    const first = await s.take();
    const order: string[] = [];
    const b = s.take(1000).then((r) => { order.push('b'); return r; });
    const c = s.take(1000).then((r) => { order.push('c'); return r; });
    first();
    (await b)();
    const last = await c;
    expect(order).toEqual(['b', 'c']);
    await expect(s.take(10)).rejects.toThrow(/busy/);
    last();
    (await s.take())();
  });
});

it('the committed demo design matches the recorded Figma data', () => {
  expect(JSON.parse(fs.readFileSync('public/examples/mainit-pa-fixture/design.json', 'utf8'))).toEqual(JSON.parse(JSON.stringify(design)));
});

it('report escapes everything that came from the page or the design', () => {
  const x = '<img src=x onerror=alert(1)>';
  const b = { x: 0, y: 0, w: 1, h: 1 };
  const r: QaResult = {
    slug: 'check', name: x, origin: 'svg', figmaUrl: '', pageUrl: `https://a.example/?${x}`, createdAt: '2026-12-22T10:00:00Z', frame: { width: 1440, height: 900 },
    findings: [{ id: '1', category: 'text', figmaNodeId: '1', layerPath: x, selector: 'p', property: 'text', design: x, page: x, designBox: b, pageBox: b, related: [], explanation: { title: x, explanation: x, likelyCause: x } }],
    unpaired: { design: 0, page: 0 }, coverage: { matchedText: 1, totalText: 1, missing: [{ id: '1', path: x, text: x, box: b }] }, summary: x, explainedBy: 'template',
  };
  const html = buildReport(r, { figma: `"><script>alert(1)</script>`, page: 'data:image/png;base64,AAAA' });
  expect(html).not.toContain('<img src=x');
  expect(html).not.toContain('<script');
  expect(html).toContain('<img src="data:image/png;base64,AAAA"');
});
