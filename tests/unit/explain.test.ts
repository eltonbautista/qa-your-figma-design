import { describe, it, expect, vi, afterEach } from 'vitest';
import { explainWithTemplates } from '@/lib/explain/templates';
import { explainFindings, type AnthropicLike } from '@/lib/explain/claude';
import type { Category, Finding, Token } from '@/lib/types';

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

describe('templates: plain-language wording', () => {
  const tokens: Token[] = [
    { name: 'Ube/700', kind: 'color', color: { r: 0x5a, g: 0x2a, b: 0x86, a: 1 } },
    { name: 'Supot/300', kind: 'color', color: { r: 0xd2, g: 0xb4, b: 0x8c, a: 1 } },
    { name: 'Ink/600', kind: 'color', color: { r: 0x6b, g: 0x5a, b: 0x4b, a: 1 } },
  ];
  const make = (category: Category, property: string, design: string | number, page: string | number, extra: Partial<Finding> = {}): Finding => ({
    ...finding(`n:${category}:${property}`, category), layerPath: 'Desktop › Nav › Delivery areas', property, design, page, ...extra,
  });
  const one = (f: Finding) => explainWithTemplates([f], tokens).findings[0].explanation!;

  it('truncation names the layer and the side that cuts off', () => {
    const e = one(make('text', 'truncation', 'truncated', 'full'));
    expect(e.title).toBe('Text is cut off in the design only');
    expect(e.explanation).toBe('In the design, “Delivery areas” is cut off with an ellipsis (…). On the page the full text shows.');
  });

  it('width rounds to one decimal, gives the difference and counts folded findings', () => {
    const child = make('size', 'width', 304, 346.67);
    const e = one(make('size', 'width', 84, 106.47, { related: [child, child] }));
    expect(e.title).toBe('Width differs (84px → 106.5px)');
    expect(e.explanation).toBe(
      '“Delivery areas” is 84px wide in the design and 106.5px on the page (22.5px wider on the page). 2 smaller size differences inside it follow from this one and are grouped under it.',
    );
  });

  it('colour says which side matches a token exactly', () => {
    expect(one(make('color', 'fill', '#5B2A87', '#5A2A86', { token: 'Ube/700' })).explanation).toContain(
      'The page matches the Ube/700 token exactly. The design is close to it but not equal',
    );
    expect(one(make('color', 'color', '#D2B48C', '#6B5A4B')).explanation).toContain('The design uses Supot/300 and the page uses Ink/600');
    expect(one(make('color', 'stroke', '#123456', '#654321', { token: 'Near/1' })).explanation).toContain('The nearest design token is Near/1.');
  });

  it('flags contrast below WCAG AA', () => {
    const e = one(make('color', 'color', '#D2B48C', '#6B5A4B', { note: 'Contrast: design 1.8:1 against #FBF4E6, page 6.0:1 against #FBF4E6' }));
    expect(e.explanation).toContain('Contrast is design 1.8:1 against #FBF4E6, page 6.0:1 against #FBF4E6.');
    expect(e.explanation).toContain('The design (1.8:1) is below the 4.5:1 WCAG AA minimum for body text.');
    expect(e.explanation).not.toContain('The page (6');
  });

  it('typography reads naturally', () => {
    expect(one(make('typography', 'fontSize', 21, 22)).explanation).toBe('“Delivery areas” is set at 21px in the design and 22px on the page (1px larger on the page).');
    expect(one(make('typography', 'fontWeight', 700, 600)).explanation).toBe('“Delivery areas” is 700 (bold) in the design and 600 (semibold) on the page.');
  });

  it('spacing hints which value is on the 4px scale, and only when exactly one is', () => {
    expect(one(make('spacing', 'gap', 23, 24)).explanation).toBe(
      'The space between items in “Delivery areas” is 23px in the design and 24px on the page. 24px is on the 4px spacing scale and 23px isn\'t, so 23px is more likely the mistake.',
    );
    expect(one(make('spacing', 'gap', 16, 24)).explanation).not.toContain('scale');
  });

  it('radius and position', () => {
    expect(one(make('radius', 'cornerRadius', 12, 20)).title).toBe('Corner radius differs (12px → 20px)');
    expect(one(make('position', 'offset', '34,35', '32,32')).explanation).toBe(
      'Inside its parent, “Delivery areas” sits at x 34, y 35 in the design and x 32, y 32 on the page, so it is 2px left and 3px higher on the page.',
    );
  });

  it('unknown or non-numeric values fall back to the generic wording', () => {
    const e = one(make('size', 'width', 'auto', 'auto-ish'));
    expect(e.title).toBe('Size differs from design');
    expect(e.explanation).toBe('width: design is auto, page is auto-ish.');
  });

  it('works with no tokens', () => {
    const e = explainWithTemplates([make('color', 'fill', '#5B2A87', '#5A2A86', { token: 'Ube/700' })]).findings[0].explanation!;
    expect(e.explanation).toContain('The nearest design token is Ube/700.');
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
