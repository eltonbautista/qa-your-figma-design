import { UserFacingError } from '@/lib/user-error';

/** The kill switch: set QA_RUN_MODE=off to pause live checks. Saved examples keep working. */
export const runsEnabled = (env: NodeJS.ProcessEnv = process.env) => env.QA_RUN_MODE !== 'off';

/** Refuses other sites' pages, then reads a size-limited JSON object. */
export async function readJson(request: Request, maxBytes: number): Promise<Record<string, unknown>> {
  if (!runsEnabled()) throw new UserFacingError('Live checks are paused right now. The saved example still works.', 503);
  const origin = request.headers.get('origin');
  if (origin !== null) {
    const host = request.headers.get('host') ?? new URL(request.url).host;
    if (!URL.canParse(origin) || new URL(origin).host !== host) throw new UserFacingError('Cross-origin requests are not allowed', 403);
  }
  if ((request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new UserFacingError('Content-Type must be application/json', 415);
  }
  const text = new TextDecoder().decode(await readLimited(request.body, maxBytes, 'That design is too large to check. Try a smaller frame.'));
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new UserFacingError('Request body must be JSON');
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new UserFacingError('Request body must be a JSON object');
  return body as Record<string, unknown>;
}

/** Reads a stream, giving up as soon as it passes `max` bytes. */
export async function readLimited(body: ReadableStream<Uint8Array> | null, max: number, message: string): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (body) {
    for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > max) throw new UserFacingError(message, 413);
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks);
}

/** What the visitor may see. Anything unexpected is logged by name only and replaced with a plain sentence. */
export function publicError(e: unknown, where: string): { message: string; status: number } {
  if (e instanceof UserFacingError) return { message: e.message, status: e.status };
  console.error(`${where} failed:`, e instanceof Error ? `${e.name}: ${e.message.split('\n')[0].slice(0, 200)}` : 'unknown error');
  return { message: 'Something went wrong on our side. Try again in a minute.', status: 500 };
}

export function errorResponse(e: unknown, where: string): Response {
  const { message, status } = publicError(e, where);
  return Response.json({ error: message }, { status });
}

/**
 * Streams one JSON object per line. Progress reaches the browser as it happens, and a streamed
 * response isn't held to Vercel's 4.5 MB limit, which full-page screenshots can pass.
 */
export function ndjson(work: (send: (line: object) => void, gone: AbortSignal) => Promise<void>, where: string): Response {
  const encoder = new TextEncoder();
  const gone = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (line: object) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(line) + '\n'));
        } catch {
          open = false; // the visitor left
        }
      };
      try {
        await work(send, gone.signal);
      } catch (e) {
        send({ type: 'error', message: publicError(e, where).message });
      }
      if (open && !gone.signal.aborted) controller.close();
    },
    cancel() {
      gone.abort(); // the visitor closed the tab
    },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' } });
}
