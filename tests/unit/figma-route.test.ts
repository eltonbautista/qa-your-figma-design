import fs from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { figmaMessage, listFrames } from '@/lib/figma/client';

const TOKEN = 'figd_SECRET_123';
const FILE = 'https://www.figma.com/design/abc123/File';
const nodes = JSON.parse(fs.readFileSync('fixtures/mainit-pa/figma-nodes.json', 'utf8'));
const box = (width: number, height: number) => ({ absoluteBoundingBox: { width, height } });

const fetchMock = vi.fn();
let logs: string[] = [];
beforeEach(() => {
  vi.resetModules(); // fresh rate limiter
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  logs = [];
  for (const m of ['log', 'error', 'warn'] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a.join(' ')));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.QA_RUN_MODE;
});

async function post(body: unknown, headers: Record<string, string> = {}) {
  const { POST } = await import('@/app/api/figma/route');
  const res = await POST(new Request('http://localhost:3000/api/figma', {
    method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost:3000', ...headers }, body: JSON.stringify(body),
  }));
  const text = await res.text();
  return { status: res.status, text, lines: text.trim().split('\n').map((l) => JSON.parse(l)) };
}

describe('POST /api/figma', () => {
  it('lists frames for a whole file, including those in sections, with one call', async () => {
    fetchMock.mockResolvedValue(Response.json({
      name: 'Shop',
      document: { children: [{ id: '0:1', type: 'CANVAS', name: 'Page 1', children: [
        { id: '1:2', type: 'FRAME', name: 'Home', ...box(1440, 3000) },
        { id: '1:9', type: 'FRAME', name: 'Old', visible: false, ...box(1440, 3000) },
        { id: '1:3', type: 'SECTION', name: 'Mobile', children: [{ id: '1:4', type: 'FRAME', name: 'Home / 390', ...box(390, 2000) }] },
        { id: '1:5', type: 'TEXT', name: 'note', ...box(100, 20) },
      ] }] },
    }));
    for (const url of [FILE, `${FILE}?node-id=0-1`]) {
      fetchMock.mockClear();
      const { lines } = await post({ url, token: TOKEN });
      expect(lines[0]).toMatchObject({ type: 'frames', file: 'Shop' });
      expect(lines[0].frames.map((f: { name: string }) => f.name)).toEqual(['Home', 'Home / 390']);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      fetchMock.mockResolvedValue(Response.json({ name: 'Shop', document: { children: [{ id: '0:1', type: 'CANVAS', name: 'P', children: [{ id: '1:2', type: 'FRAME', name: 'Home', ...box(1440, 3000) }, { id: '1:4', type: 'FRAME', name: 'Home / 390', ...box(390, 2000) }] }] } }));
    }
  });

  it('imports a frame with its picture and never sends the token back', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.includes('/nodes?') ? Response.json(nodes)
        : url.includes('/v1/images/') ? Response.json({ images: { '1:198': 'https://s3.example/x.png' } })
          : new Response(new Uint8Array([1, 2, 3])));
    const { lines, text } = await post({ url: `${FILE}?node-id=1-198`, token: `  ${TOKEN}\n` });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ type: 'design', id: '1:198', image: 'AQID', design: { name: 'Desktop / 1440', origin: 'figma' } });
    expect(text).not.toContain(TOKEN);
    const calls = fetchMock.mock.calls as [string, RequestInit][];
    expect(calls).toHaveLength(3);
    expect((calls[0][1].headers as Record<string, string>)['X-Figma-Token']).toBe(TOKEN); // trimmed
    expect(JSON.stringify(calls[2])).not.toContain(TOKEN); // not sent to the image host
    expect(calls.every(([u]) => !u.includes(TOKEN))).toBe(true);
  });

  it.each([401, 403, 404, 429, 500])('explains HTTP %i without leaking the token', async (status) => {
    fetchMock.mockResolvedValue(new Response(`echo ${TOKEN}`, { status, headers: { 'retry-after': '396000' } }));
    const { lines, text } = await post({ url: `${FILE}?node-id=1-2`, token: TOKEN });
    expect(lines[0].type).toBe('error');
    expect(text + logs.join()).not.toContain(TOKEN);
  });

  it('does not leak the token when the network fails', async () => {
    fetchMock.mockRejectedValue(new Error(`connect failed for ${TOKEN}`));
    const { text } = await post({ url: `${FILE}?node-id=1-2`, token: TOKEN });
    expect(text + logs.join()).not.toContain(TOKEN);
  });

  it('refuses bad input before calling Figma', async () => {
    expect((await post({ url: 'https://evil.example/design/x', token: TOKEN })).status).toBe(400);
    expect((await post({ url: FILE, token: '' })).status).toBe(400);
    expect((await post({ url: FILE, token: 'a\nb: c' })).status).toBe(400);
    expect((await post({ url: FILE, token: TOKEN }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await post({ url: FILE, token: TOKEN }, { 'content-type': 'text/plain' })).status).toBe(415);
    process.env.QA_RUN_MODE = 'off';
    expect((await post({ url: FILE, token: TOKEN })).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it('says how long to wait in units people use', () => {
  expect(figmaMessage(429, 396_000)).toContain('about 5 days');
  expect(figmaMessage(429, 5400)).toContain('about 2 hours');
  expect(figmaMessage(429, 30)).toContain('about 1 minute.');
  expect(figmaMessage(429, null)).toContain('export the frame as SVG');
});
it('lists nothing for an empty file', () => expect(listFrames([])).toEqual([]));
