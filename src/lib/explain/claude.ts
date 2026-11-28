import Anthropic from '@anthropic-ai/sdk';
import { explainWithTemplates } from '@/lib/explain/templates';
import type { Finding, Token } from '@/lib/types';

export const DEFAULT_MODEL = 'claude-opus-5-5';
const TIMEOUT_MS = 30_000;

/** Narrow slice of the SDK we call, so tests can inject a mock. */
export interface AnthropicLike {
  messages: {
    create(
      params: Record<string, unknown>,
      options?: { timeout?: number; maxRetries?: number },
    ): Promise<{ content: { type: string; text?: string }[] }>;
  };
}

type Item = { id: string; title: string; explanation: string; likelyCause: string };
type Explained = { findings: Finding[]; summary: string; explainedBy: 'claude' | 'template' };

export const SYSTEM_PROMPT = [
  'You are a design QA reviewer writing for a front-end developer.',
  'You are given findings that were measured by code, comparing a Figma design to a built page, plus the design tokens.',
  'Explain each finding in plain language. Use neutral wording: describe the difference, do not blame anyone.',
  'Rules:',
  '- Only explain the findings you are given. Never add, merge, drop or invent findings. Use each finding id exactly as given.',
  '- Only use values that appear in the data. Do not invent numbers, colours or selectors.',
  '- When a token is one step off the page value, the likely cause may be Figma hygiene (a detached style or detached component).',
  '- Keep each title under 8 words, each explanation to 1-2 sentences, each likelyCause to 1 sentence.',
  '- Also write a one or two sentence summary of the whole report.',
].join('\n');

const SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          explanation: { type: 'string' },
          likelyCause: { type: 'string' },
        },
        required: ['id', 'title', 'explanation', 'likelyCause'],
        additionalProperties: false,
      },
    },
  },
  required: ['summary', 'items'],
  additionalProperties: false,
};

function flatten(findings: Finding[]): Finding[] {
  return findings.flatMap((f) => [f, ...flatten(f.related)]);
}

function slim(f: Finding) {
  return {
    id: f.id, category: f.category, layerPath: f.layerPath, selector: f.selector, property: f.property,
    design: f.design, page: f.page, token: f.token, note: f.note, designBox: f.designBox, pageBox: f.pageBox,
    relatedIds: f.related.map((r) => r.id),
  };
}

export function buildPrompt(findings: Finding[], tokens: Token[]): string {
  return [
    'Findings (JSON):',
    JSON.stringify(flatten(findings).map(slim)),
    '',
    'Design tokens (JSON):',
    JSON.stringify(tokens),
    '',
    'Return one item per finding id, plus a summary.',
  ].join('\n');
}

function parse(text: string): { summary: string; items: Item[] } | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const d = data as { summary?: unknown; items?: unknown };
  if (typeof d.summary !== 'string' || !Array.isArray(d.items)) return null;
  const items = d.items.filter(
    (i): i is Item =>
      !!i && typeof i === 'object' &&
      ['id', 'title', 'explanation', 'likelyCause'].every((k) => typeof (i as Record<string, unknown>)[k] === 'string'),
  );
  return { summary: d.summary, items };
}

function apply(f: Finding, byId: Map<string, Item>): Finding {
  const it = byId.get(f.id);
  return {
    ...f,
    explanation: it ? { title: it.title, explanation: it.explanation, likelyCause: it.likelyCause } : f.explanation,
    related: f.related.map((r) => apply(r, byId)),
  };
}

export async function explainFindings(findings: Finding[], tokens: Token[], client?: AnthropicLike): Promise<Explained> {
  const fallback = explainWithTemplates(findings, tokens);
  if (findings.length === 0) return fallback;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return fallback;

  try {
    const c = client ?? (new Anthropic({ apiKey, maxRetries: 0, timeout: TIMEOUT_MS }) as unknown as AnthropicLike);
    const res = await c.messages.create(
      {
        model: process.env.CLAUDE_MODEL || DEFAULT_MODEL,
        max_tokens: 8000,
        system: SYSTEM_PROMPT,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
        messages: [{ role: 'user', content: buildPrompt(findings, tokens) }],
      },
      { timeout: TIMEOUT_MS, maxRetries: 0 },
    );
    const block = res.content.find((b) => b.type === 'text');
    const parsed = block?.text ? parse(block.text) : null;
    if (!parsed) throw new Error('malformed response');

    const known = new Set(flatten(findings).map((f) => f.id));
    const byId = new Map(parsed.items.filter((i) => known.has(i.id)).map((i) => [i.id, i]));
    if (byId.size === 0) throw new Error('no usable items');
    // Fill from templates first so any finding Claude skipped keeps template text.
    const out = fallback.findings.map((f) => apply(f, byId));
    return { findings: out, summary: parsed.summary || fallback.summary, explainedBy: 'claude' };
  } catch (e) {
    const reason = e instanceof Error ? e.name : 'error';
    console.warn(`explain: Claude unavailable (${reason}); using template explanations`);
    return fallback;
  }
}
