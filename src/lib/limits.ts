import { UserFacingError } from '@/lib/user-error';

export interface Limit { max: number; windowMs: number }

/**
 * Sliding-window limiter in memory. Each server instance counts on its own, so this stops one
 * visitor from hogging the tool but is not a global cap (see docs/OWNER-TODO.md for that).
 */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private limit: Limit, private now: () => number = Date.now) {}

  take(key: string): void {
    const t = this.now();
    const since = t - this.limit.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((h) => h > since);
    if (recent.length >= this.limit.max) {
      const minutes = Math.max(1, Math.ceil((recent[0] + this.limit.windowMs - t) / 60_000));
      throw new UserFacingError(`That’s a lot of requests in a short time. Try again in about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`, 429);
    }
    this.hits.delete(key);
    // Bounded: drop the longest-idle visitors rather than grow forever.
    if (this.hits.size >= 5000) this.hits.delete(this.hits.keys().next().value!);
    this.hits.set(key, [...recent, t]);
  }
}

const BUSY = 'The checker is busy with other pages right now. Try again in a minute.';

/** At most `max` jobs at once. Others wait their turn for a while, in order, instead of failing straight away. */
export class Slots {
  private used = 0;
  private queue: (() => void)[] = [];
  constructor(private max: number, private maxQueue = 6) {}

  /** Resolves with a function that gives the slot back. `onWait` runs only if there is a wait. */
  async take(waitMs = 0, onWait?: () => void): Promise<() => void> {
    if (this.used >= this.max) {
      if (waitMs <= 0 || this.queue.length >= this.maxQueue) throw new UserFacingError(BUSY, 503);
      onWait?.();
      await new Promise<void>((resolve, reject) => {
        const turn = () => { clearTimeout(timer); resolve(); };
        const timer = setTimeout(() => {
          this.queue.splice(this.queue.indexOf(turn), 1);
          reject(new UserFacingError(BUSY, 503));
        }, waitMs);
        this.queue.push(turn);
      });
      // The slot was handed over by whoever released it, so `used` already counts it.
    } else {
      this.used++;
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const next = this.queue.shift();
      if (next) next();
      else this.used--;
    };
  }
}

/** Vercel sets these headers itself, so a visitor can't fake them there. */
export function clientKey(headers: Headers): string {
  return headers.get('x-real-ip') ?? headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local';
}
