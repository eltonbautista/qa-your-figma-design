import { describe, it, expect, vi, afterEach } from 'vitest';
import { explainWithTemplates } from '@/lib/explain/templates';
import { explainFindings, type AnthropicLike } from '@/lib/explain/claude';
import type { Category, Finding } from '@/lib/types';

const box = { x: 0, y: 0, w: 10, h: 10 };
function finding(id: string, category: Category = 'color', related: Finding[] = []): Finding {
  return {
    id, category, figmaNodeId: id.split(':')[0], layerPath: 'Page/Layer', selector: '.x',
    property: 'prop', design: 'DESIGNVAL', page: 'PAGEVAL', designBox: box, pageBox: box, related,
  };
}
function mockClient(text: string | (() => never)) {
  const create = vi.fn(async () => {
    if (typeof text === 'function') text();
    return { content: [{ type: 'text', text }] };
  });
  return { client: { messages: { create } } as unknown as AnthropicLike, create };
}
const item = (id: string, t = 'T') => ({ id, title: `${t} title`, explanation: `${t} expl`, likelyCause: `${t} cause` });

afterEach(() => vi.unstubAllEnvs());

describe('templates', () => {
  it('cover every category', () => {
    const cats: Category[] = ['color', 'typography', 'spacing', 'position', 'size', 'radius', 'text'];
    const out = explainWithTemplates(cats.map((c) => finding(`n:${c}:p`, c)));
    expect(out.findings).toHaveLength(7);
    for (const f of out.findings) {
      expect(f.explanation!.title.length).toBeGreaterThan(0);
      expect(f.explanation!.explanation).toContain('DESIGNVAL');
      expect(f.explanation!.explanation).toContain('PAGEVAL');
    }
  });
});

describe('explainFindings', () => {
  it('drops unknown ids', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    const { client } = mockClient(JSON.stringify({ summary: 'S', items: [item('real-id', 'REAL'), item('made-up', 'MADEUP')] }));
    const out = await explainFindings([finding('real-id')], [], client);
    expect(out.explainedBy).toBe('claude');
    expect(out.findings.map((f) => f.id)).toEqual(['real-id']);
    expect(out.findings[0].explanation!.title).toBe('REAL title');
    expect(JSON.stringify(out)).not.toContain('MADEUP');
  });

  it('no key -> template, no client call', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const { client, create } = mockClient('{}');
    const out = await explainFindings([finding('a')], [], client);
    expect(out.explainedBy).toBe('template');
    expect(create).not.toHaveBeenCalled();
  });

  it('client throws -> template', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { client } = mockClient(() => { throw new Error('boom'); });
    const out = await explainFindings([finding('a')], [], client);
    expect(out.explainedBy).toBe('template');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).not.toContain('test-key');
    warn.mockRestore();
  });

  it('malformed response -> template', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const bad of ['not json', JSON.stringify({ summary: 1 }), JSON.stringify({ summary: 'x', items: 'no' })]) {
      const { client } = mockClient(bad);
      const out = await explainFindings([finding('a')], [], client);
      expect(out.explainedBy).toBe('template');
    }
    warn.mockRestore();
  });

  it('missing item keeps template text, including related', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    const child = finding('c:color:p');
    const parent = finding('p:size:p', 'size', [child]);
    const other = finding('o:color:p');
    const { client } = mockClient(JSON.stringify({ summary: 'S', items: [item('p:size:p', 'CL'), item('c:color:p', 'CH')] }));
    const out = await explainFindings([parent, other], [], client);
    expect(out.explainedBy).toBe('claude');
    expect(out.findings[0].explanation!.title).toBe('CL title');
    expect(out.findings[0].related[0].explanation!.title).toBe('CH title');
    expect(out.findings[1].explanation!.explanation).toContain('DESIGNVAL'); // template text
  });

  it('no usable items -> template', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const items of [[], [item('made-up')], [{ id: 'a', title: 1 }]]) {
      const { client } = mockClient(JSON.stringify({ summary: 'S', items }));
      const out = await explainFindings([finding('a')], [], client);
      expect(out.explainedBy).toBe('template');
      expect(out.findings[0].explanation!.explanation).toContain('DESIGNVAL');
    }
    warn.mockRestore();
  });

  it('prompt has no images and lists every finding id', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    const child = finding('c:color:p');
    const { client, create } = mockClient(JSON.stringify({ summary: 'S', items: [] }));
    await explainFindings([finding('p:size:p', 'size', [child]), finding('o:color:p')], [], client);
    const req = (create.mock.calls[0] as unknown[])[0] as { messages: { content: unknown }[] };
    const content = req.messages[0].content;
    expect(typeof content).toBe('string');
    const s = JSON.stringify(req);
    expect(s).not.toContain('"type":"image"');
    for (const id of ['p:size:p', 'c:color:p', 'o:color:p']) expect(s).toContain(id);
  });
});
