import type { FrameInfo } from '@/lib/figma/client';
import type { DesignSource, QaResult } from '@/lib/types';
import { base64ToBlob } from './images';
import { newKey, type ImportedDesign } from './import';

const OFFLINE = 'Could not reach the server. Check your connection and try again.';
const CUT_OFF = 'The connection closed before the check finished. Try again.';

/** POSTs JSON and hands over each line of the reply as it arrives. */
async function stream(path: string, body: unknown, onLine: (line: Record<string, unknown>) => void): Promise<void> {
  let res: Response;
  try {
    res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error(OFFLINE);
  }
  if (!res.ok || !res.body) {
    if (res.status === 413) throw new Error('That design is too large to check. Try a smaller frame.');
    const json = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(json?.error ?? 'Something went wrong. Try again in a minute.');
  }
  const handle = (text: string) => {
    if (!text.trim()) return;
    let line: Record<string, unknown>;
    try {
      line = JSON.parse(text);
    } catch {
      throw new Error(CUT_OFF);
    }
    if (line.type === 'error') throw new Error(String(line.message));
    onLine(line);
  };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let parts: string[] = [];
  for (;;) {
    const chunk = await reader.read().catch(() => { throw new Error(CUT_OFF); });
    if (chunk.done) break;
    const pieces = decoder.decode(chunk.value, { stream: true }).split('\n');
    parts.push(pieces[0]);
    for (const next of pieces.slice(1)) {
      handle(parts.join(''));
      parts = [next];
    }
  }
  handle(parts.join(''));
}

export type FigmaImport = { frames: FrameInfo[]; file: string } | { designs: ImportedDesign[]; problems: string[] };

export async function importFromFigma(url: string, token: string, nodeIds?: string[]): Promise<FigmaImport> {
  let list: { frames: FrameInfo[]; file: string } | null = null;
  const designs: ImportedDesign[] = [];
  const problems: string[] = [];
  await stream('/api/figma', { url, token, nodeIds }, (line) => {
    if (line.type === 'frames') list = { frames: line.frames as FrameInfo[], file: String(line.file) };
    if (line.type === 'skipped') problems.push(String(line.message));
    if (line.type === 'design') {
      designs.push({ key: newKey(), design: line.design as DesignSource, image: base64ToBlob(String(line.image), 'image/png') });
    }
  });
  return list ?? { designs, problems };
}

export type Stage = 'waiting' | 'opening' | 'loading' | 'reading' | 'comparing';

export async function checkPage(
  input: { design: DesignSource; pageUrl: string; ignore: string[] },
  onStage: (s: Stage) => void,
): Promise<{ result: QaResult; screenshot: Blob }> {
  let done: { result: QaResult; screenshot: Blob } | null = null;
  await stream('/api/check', input, (line) => {
    if (line.type === 'stage') onStage(line.stage as Stage);
    if (line.type === 'result') done = { result: line.result as QaResult, screenshot: base64ToBlob(String(line.screenshot), 'image/png') };
  });
  if (!done) throw new Error(CUT_OFF);
  return done;
}
