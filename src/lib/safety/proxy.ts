import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import { isPublicAddress, lookupAll, type LookupAll } from './address';

export interface GuardProxy {
  /** `http://127.0.0.1:<port>`, for Chromium's proxy setting. */
  server: string;
  /** `host:port` of every refused connection. */
  blocked: string[];
  close(): Promise<void>;
}

export interface GuardProxyOptions {
  lookup?: LookupAll;
  allow?: (ip: string, port: number) => boolean;
  /** Total bytes the page may download before connections are cut. */
  maxBytes?: number;
}

const HOP_BY_HOP = ['proxy-connection', 'proxy-authorization', 'connection', 'keep-alive', 'te', 'trailer', 'upgrade'];

/**
 * A forward proxy that all of the browser's traffic goes through.
 *
 * Checking the typed URL is not enough: a public page can redirect to, or load an image from, an
 * internal address, and a hostname can resolve to a different address a moment later. The proxy
 * sees every connection including redirect hops, resolves the name itself, and connects to the
 * exact address it checked.
 */
export async function startGuardProxy({
  lookup = lookupAll,
  allow = (ip, port) => isPublicAddress(ip) && (port === 80 || port === 443),
  maxBytes = 80 * 1024 * 1024,
}: GuardProxyOptions = {}): Promise<GuardProxy> {
  const blocked: string[] = [];
  const sockets = new Set<Duplex>();
  let bytes = 0;

  const track = (s: Duplex) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
    s.on('error', () => s.destroy());
  };
  const meter = (s: Duplex) => {
    s.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > maxBytes) for (const open of sockets) open.destroy();
    });
  };
  /** The address to connect to, or null when any address of the host is not allowed. */
  const resolve = async (host: string, port: number): Promise<string | null> => {
    try {
      const ips = await lookup(host.replace(/^\[|\]$/g, ''));
      if (bytes <= maxBytes && ips.length > 0 && ips.every((ip) => allow(ip, port))) {
        // Vercel functions have no IPv6 route, so prefer IPv4 when the host has both.
        return ips.find((ip) => net.isIPv4(ip)) ?? ips[0];
      }
    } catch {
      // unresolvable: treated as blocked
    }
    blocked.push(`${host}:${port}`);
    return null;
  };

  const server = http.createServer(async (req, res) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '');
      if (url.protocol !== 'http:') throw new Error('not http');
    } catch {
      res.writeHead(400).end();
      return;
    }
    const port = Number(url.port || 80);
    const ip = await resolve(url.hostname, port);
    if (!ip) {
      res.writeHead(403).end();
      return;
    }
    const headers: http.OutgoingHttpHeaders = { ...req.headers, host: url.host };
    for (const h of HOP_BY_HOP) delete headers[h];
    const upstream = http.request(
      { host: ip, port, method: req.method, path: url.pathname + url.search, headers, agent: false },
      (up) => {
        res.writeHead(up.statusCode ?? 502, up.headers);
        up.pipe(res);
      },
    );
    upstream.on('socket', (s) => {
      track(s);
      meter(s);
    });
    upstream.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  });

  server.on('connection', track);
  // Tunnels: https, and WebSockets of either kind.
  server.on('connect', async (req: http.IncomingMessage, client: Duplex, head: Buffer) => {
    const m = (req.url ?? '').match(/^(.+):(\d+)$/);
    const port = m ? Number(m[2]) : 0;
    const ip = m ? await resolve(m[1], port) : null;
    if (!ip) {
      client.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    if (client.destroyed) return;
    const upstream = net.connect(port, ip, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    track(upstream);
    meter(upstream);
    upstream.on('close', () => client.destroy());
    client.on('close', () => upstream.destroy());
  });

  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as net.AddressInfo;
  return {
    server: `http://127.0.0.1:${port}`,
    blocked,
    close: () =>
      new Promise((done) => {
        server.close(() => done());
        for (const s of sockets) s.destroy();
      }),
  };
}
