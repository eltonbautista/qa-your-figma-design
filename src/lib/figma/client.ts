import { readLimited } from '@/lib/http';
import { UserFacingError } from '@/lib/user-error';

const API = 'https://api.figma.com/v1';
const TIMEOUT_MS = 45_000;
const MAX_JSON = 50 * 1024 * 1024;
const MAX_IMAGE = 25 * 1024 * 1024;

function wait(seconds: number): string {
  const [n, unit] = seconds < 3600 ? [seconds / 60, 'minute'] : seconds < 172_800 ? [seconds / 3600, 'hour'] : [seconds / 86_400, 'day'];
  const count = Math.max(1, Math.ceil(n));
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

/** Says what to do next, and never repeats the request (it carries the token). */
export function figmaMessage(status: number, retryAfter: number | null): string {
  if (status === 401 || status === 403) {
    return 'Figma refused that token for this file. Check that the token has the file_content:read scope, has not expired, and that you can open the file.';
  }
  if (status === 404 || status === 400) return 'Figma could not find that file or frame. Copy the link again from Figma.';
  if (status === 429) {
    const when = retryAfter ? ` Figma says to try again in about ${wait(retryAfter)}.` : '';
    return `Your Figma API allowance is used up.${when} You can export the frame as SVG and upload it instead, which has no limit.`;
  }
  return `Figma answered with an error (HTTP ${status}). Try again in a few minutes.`;
}

async function figmaGet(path: string, token: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { headers: { 'X-Figma-Token': token }, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' });
  } catch {
    throw new UserFacingError('Figma took too long to answer. Try again, or pick a smaller frame.', 504);
  }
  if (!res.ok) throw new UserFacingError(figmaMessage(res.status, Number(res.headers.get('retry-after')) || null), res.status === 429 ? 429 : 400);
  const body = await readLimited(res.body, MAX_JSON, 'That part of the Figma file is too large to import. Pick a single frame.');
  return JSON.parse(body.toString('utf8'));
}

const idList = (ids: string[]) => ids.map(encodeURIComponent).join(',');

/** Figma counts calls, not frames, so several frames are fetched in one call. */
export async function fetchFigmaNodes(fileKey: string, nodeIds: string | string[], token: string): Promise<unknown> {
  return figmaGet(`/files/${encodeURIComponent(fileKey)}/nodes?ids=${idList([nodeIds].flat())}`, token);
}

export async function fetchFigmaImageUrls(
  fileKey: string,
  nodeIds: string[],
  token: string,
  format: 'png' | 'svg' = 'png',
): Promise<Record<string, string | null>> {
  const data = (await figmaGet(`/images/${encodeURIComponent(fileKey)}?ids=${idList(nodeIds)}&format=${format}&scale=1`, token)) as {
    images?: Record<string, string | null>;
  };
  return data.images ?? {};
}

export async function downloadImage(url: string | null | undefined): Promise<Buffer> {
  if (!url) throw new UserFacingError('Figma could not draw this frame. Check that it is visible and not empty.');
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new UserFacingError('The picture of the frame took too long to download from Figma. Try again.', 504);
  }
  if (!res.ok) throw new UserFacingError('The picture of the frame could not be downloaded from Figma. Try again.', 502);
  return readLimited(res.body, MAX_IMAGE, 'The picture of this frame is too large.');
}

export async function fetchFigmaImage(fileKey: string, nodeId: string, token: string, format: 'png' | 'svg' = 'png'): Promise<Buffer> {
  return downloadImage((await fetchFigmaImageUrls(fileKey, [nodeId], token, format))[nodeId]);
}

export interface FrameInfo { id: string; name: string; page: string; width: number; height: number }

interface RawNode {
  id: string; name: string; type: string; visible?: boolean; children?: RawNode[];
  absoluteBoundingBox?: { width: number; height: number } | null;
}

/** Screens in a list of canvases: top-level frames, plus frames directly inside sections. */
export function listFrames(canvases: RawNode[]): FrameInfo[] {
  const out: FrameInfo[] = [];
  const visit = (n: RawNode, page: string) => {
    if (n.visible === false) return;
    if (n.type === 'SECTION') n.children?.forEach((c) => visit(c, page));
    const b = n.absoluteBoundingBox;
    if ((n.type === 'FRAME' || n.type === 'COMPONENT' || n.type === 'INSTANCE') && b) {
      out.push({ id: n.id, name: n.name, page, width: Math.round(b.width), height: Math.round(b.height) });
    }
  };
  for (const c of canvases) if (c.type === 'CANVAS') c.children?.forEach((n) => visit(n, c.name));
  return out;
}

/** Pages, their children and one level more (frames in sections), without the layers inside. */
export async function fetchFigmaFrames(fileKey: string, token: string): Promise<{ file: string; frames: FrameInfo[] }> {
  const data = (await figmaGet(`/files/${encodeURIComponent(fileKey)}?depth=3`, token)) as { name?: string; document?: RawNode };
  return { file: data.name ?? 'Figma file', frames: listFrames(data.document?.children ?? []) };
}
