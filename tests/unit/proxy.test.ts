import http from 'node:http';
import net from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startGuardProxy, type GuardProxy, type GuardProxyOptions } from '@/lib/safety/proxy';

const closers: (() => unknown)[] = [];
afterEach(async () => {
  for (const c of closers.splice(0)) await c();
});
async function proxy(opts?: GuardProxyOptions): Promise<GuardProxy> {
  const p = await startGuardProxy(opts);
  closers.push(() => p.close());
  return p;
}
async function listen(server: net.Server): Promise<number> {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  closers.push(() => server.close());
  return (server.address() as net.AddressInfo).port;
}
/** Sends raw text to the proxy and collects the reply until `until` appears or it closes. */
function talk(p: GuardProxy, send: string, until?: string, then?: (s: net.Socket) => void): Promise<string> {
  return new Promise((resolve) => {
    const s = net.connect(Number(new URL(p.server).port), '127.0.0.1', () => s.write(send));
    let out = '';
    let fired = false;
    s.on('data', (d) => {
      out += d;
      if (then && !fired && out.includes('\r\n\r\n')) {
        fired = true;
        then(s);
      }
      if (until && out.includes(until)) s.destroy();
    });
    s.on('close', () => resolve(out));
    s.on('error', () => resolve(out));
  });
}

describe('guard proxy', () => {
  it('refuses a tunnel to a private address and records it', async () => {
    const p = await proxy();
    expect(await talk(p, 'CONNECT 10.0.0.1:443 HTTP/1.1\r\n\r\n')).toMatch(/^HTTP\/1\.1 403/);
    expect(p.blocked).toEqual(['10.0.0.1:443']);
  });

  it('refuses unusual ports on public addresses', async () => {
    const p = await proxy({ lookup: async () => ['8.8.8.8'] });
    expect(await talk(p, 'CONNECT example.com:22 HTTP/1.1\r\n\r\n')).toMatch(/^HTTP\/1\.1 403/);
  });

  it('tunnels to an allowed target', async () => {
    const port = await listen(net.createServer((s) => s.pipe(s)));
    const p = await proxy({ allow: (_, q) => q === port });
    const out = await talk(p, `CONNECT 127.0.0.1:${port} HTTP/1.1\r\n\r\n`, 'ping', (s) => s.write('ping'));
    expect(out).toContain('200 Connection Established');
    expect(out).toContain('ping');
  });

  it('forwards plain HTTP and keeps the Host header', async () => {
    let host: string | undefined;
    const port = await listen(http.createServer((q, r) => { host = q.headers.host; r.end('hello'); }));
    const p = await proxy({ lookup: async () => ['127.0.0.1'], allow: () => true });
    expect(await talk(p, `GET http://site.test:${port}/ HTTP/1.1\r\nHost: evil\r\n\r\n`, 'hello')).toContain('hello');
    expect(host).toBe(`site.test:${port}`);
  });

  it('connects to the address it checked, looking the name up once', async () => {
    const port = await listen(http.createServer((_, r) => r.end('hello')));
    const lookup = vi.fn(async () => ['127.0.0.1']);
    const p = await proxy({ lookup, allow: () => true });
    await talk(p, `GET http://rebind.test:${port}/ HTTP/1.1\r\nHost: x\r\n\r\n`, 'hello');
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('survives a site that answers with an impossible status', async () => {
    const port = await listen(net.createServer((s) => s.end('HTTP/1.1 099 X\r\nContent-Length: 0\r\n\r\n')));
    const p = await proxy({ allow: () => true });
    await talk(p, `GET http://127.0.0.1:${port}/ HTTP/1.1\r\nHost: x\r\n\r\n`);
    expect(await talk(p, 'CONNECT 10.0.0.1:x HTTP/1.1\r\n\r\n')).toMatch(/403|400/);
  });

  it('looks each host up once and limits how many a page can use', async () => {
    const lookup = vi.fn(async () => ['10.0.0.1']);
    const p = await proxy({ lookup, maxHosts: 3 });
    for (const h of ['a', 'a', 'b', 'c', 'd', 'e']) await talk(p, `CONNECT ${h}.test:443 HTTP/1.1\r\n\r\n`);
    expect(lookup).toHaveBeenCalledTimes(3);
  });

  it('cuts a page that downloads too much', async () => {
    const port = await listen(http.createServer((_, r) => r.end(Buffer.alloc(500_000))));
    const p = await proxy({ allow: () => true, maxBytes: 100_000 });
    const out = await talk(p, `GET http://127.0.0.1:${port}/ HTTP/1.1\r\nHost: x\r\n\r\n`);
    expect(out.length).toBeLessThan(500_000);
    expect(await talk(p, `GET http://127.0.0.1:${port}/ HTTP/1.1\r\nHost: x\r\n\r\n`, ' 403 ')).toMatch(/ 403 /);
  });
});
