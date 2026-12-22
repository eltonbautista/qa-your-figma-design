import { checkFrameSize, DESIGN_LIMITS } from '@/lib/design/parse';
import { downloadImage, fetchFigmaFrames, fetchFigmaImageUrls, fetchFigmaNodes, listFrames } from '@/lib/figma/client';
import { normalizeFigma } from '@/lib/figma/normalize';
import { parseFigmaLink } from '@/lib/figma/url';
import { errorResponse, ndjson, publicError, readJson } from '@/lib/http';
import { clientKey, RateLimiter, Slots } from '@/lib/limits';
import { UserFacingError } from '@/lib/user-error';
import type { DesignSource } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 120;

const MAX_FRAMES = 8;
const NODE_ID = /^I?\d+:\d+(;\d+:\d+)*$/;
const limiter = new RateLimiter({ max: 30, windowMs: 10 * 60_000 });
/** Each import can hold tens of megabytes, and one server has 2 GB for everyone. */
const slots = new Slots(3, 10);

/**
 * Imports designs from Figma with the visitor's own token, which is used for these calls only and
 * is never stored, logged or sent back.
 *
 * A link to a whole file or page answers with its frames to choose from. A link to a frame, or a
 * list of `nodeIds`, answers with the designs.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    const body = await readJson(request, 20_000);
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (typeof body.url !== 'string' || !body.url.trim()) throw new UserFacingError('Paste a link to your Figma file or frame');
    if (!/^[\x21-\x7e]{1,300}$/.test(token)) throw new UserFacingError('Paste your Figma access token');
    let link: ReturnType<typeof parseFigmaLink>;
    try {
      link = parseFigmaLink(body.url.trim());
    } catch (e) {
      throw new UserFacingError(e instanceof Error ? e.message : 'Not a Figma link');
    }
    const picked = Array.isArray(body.nodeIds) ? body.nodeIds.filter((i): i is string => typeof i === 'string' && NODE_ID.test(i)) : [];
    if (picked.length > MAX_FRAMES) throw new UserFacingError(`Pick up to ${MAX_FRAMES} frames at a time.`);
    limiter.take(clientKey(request.headers));

    // Links copied from the browser bar often carry node-id=0-1, which is just the first page.
    const ids = picked.length > 0 ? picked : link.nodeId && link.nodeId !== '0:1' ? [link.nodeId] : [];

    return ndjson(async (send) => {
      const release = await slots.take(30_000);
      try {
        await run(send);
      } finally {
        release();
      }
    }, 'figma');

    async function run(send: (line: object) => void) {
      if (ids.length === 0) {
        send({ type: 'frames', ...(await fetchFigmaFrames(link.fileKey, token)) });
        return;
      }
      const raw = (await fetchFigmaNodes(link.fileKey, ids, token)) as {
        name?: string;
        nodes?: Record<string, { document?: Parameters<typeof listFrames>[0][number] } | null>;
      };
      const only = ids.length === 1 ? raw.nodes?.[ids[0]]?.document : undefined;
      if (only?.type === 'CANVAS') {
        send({ type: 'frames', file: raw.name ?? 'Figma file', frames: listFrames([only]) });
        return;
      }

      const designs: { id: string; design: DesignSource }[] = [];
      for (const id of ids) {
        try {
          const { frame, elements, tokens } = normalizeFigma(raw, id, []);
          const name = elements[0].name;
          checkFrameSize(name, frame);
          if (elements.length > DESIGN_LIMITS.elements) throw new UserFacingError(`“${name}” has too many layers (${elements.length}). Pick a smaller frame.`);
          const figmaUrl = `https://www.figma.com/design/${link.fileKey}?node-id=${encodeURIComponent(id.replace(/:/g, '-'))}`;
          designs.push({ id, design: { name, origin: 'figma', figmaUrl, frame, elements, tokens } });
        } catch (e) {
          send({ type: 'skipped', id, message: e instanceof UserFacingError ? e.message : 'Figma could not find that frame.' });
        }
      }
      if (designs.length === 0) return;
      const urls = await fetchFigmaImageUrls(link.fileKey, designs.map((d) => d.id), token);
      for (const { id, design } of designs) {
        try {
          send({ type: 'design', id, design, image: (await downloadImage(urls[id])).toString('base64') });
        } catch (e) {
          send({ type: 'skipped', id, message: publicError(e, 'figma image').message });
        }
      }
    }
  } catch (e) {
    return errorResponse(e, 'figma');
  }
}
