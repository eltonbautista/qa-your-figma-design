import { describe, expect, it, vi } from 'vitest';
import type { Browser } from 'playwright-core';
import { capturePage } from '@/lib/page/capture';

const VIEW = { width: 800, height: 600 };
const never = () => new Promise<never>(() => {});

describe('capture deadline', () => {
  it('ends when the browser never finishes starting', async () => {
    await expect(capturePage('https://example.com/', VIEW, { launch: never, deadlineMs: 50, closeMs: 20 })).rejects.toThrow(/too long/);
  }, 1000);

  it('ends when the browser is stuck and ignores being closed', async () => {
    const browser = { newContext: never, close: never } as unknown as Browser;
    await expect(capturePage('https://example.com/', VIEW, { launch: async () => browser, deadlineMs: 50, closeMs: 20 })).rejects.toThrow(/too long/);
  }, 1000);

  it('closes a browser that starts after the deadline', async () => {
    const close = vi.fn(async () => {});
    const launch = () => new Promise<Browser>((done) => setTimeout(() => done({ newContext: never, close } as unknown as Browser), 100));
    await expect(capturePage('https://example.com/', VIEW, { launch, deadlineMs: 30, closeMs: 20 })).rejects.toThrow(/too long/);
    await vi.waitFor(() => expect(close).toHaveBeenCalled());
  }, 1000);
});
