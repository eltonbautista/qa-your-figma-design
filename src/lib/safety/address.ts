import dns from 'node:dns';
import { BlockList, isIP } from 'node:net';

/** Everything that is not ordinary public internet: private, loopback, link-local (cloud metadata), reserved. */
const V4: [string, number][] = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
const blocked4 = new BlockList();
for (const [net, bits] of V4) blocked4.addSubnet(net, bits, 'ipv4');

/** Global unicast is 2000::/3. Only that range is allowed, minus the parts that embed or tunnel IPv4. */
const global6 = new BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const blocked6 = new BlockList();
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as [string, number][]) {
  blocked6.addSubnet(net, bits, 'ipv6');
}

/** `::ffff:a.b.c.d` in either spelling → `a.b.c.d`. */
function unwrapMapped(ip: string): string {
  let host: string;
  try {
    host = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  } catch {
    return ip;
  }
  const m = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (!m) return ip;
  const hi = parseInt(m[1], 16);
  const lo = parseInt(m[2], 16);
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
}

export function isPublicAddress(raw: string): boolean {
  if (raw.includes('%')) return false; // a zone id only makes sense for link-local addresses
  const ip = isIP(raw) === 6 ? unwrapMapped(raw) : raw;
  const kind = isIP(ip);
  if (kind === 4) return !blocked4.check(ip, 'ipv4');
  if (kind === 6) return global6.check(ip, 'ipv6') && !blocked6.check(ip, 'ipv6');
  return false;
}

export type LookupAll = (host: string) => Promise<string[]>;

export const lookupAll: LookupAll = async (host) => {
  if (isIP(host)) return [host];
  return (await dns.promises.lookup(host, { all: true, verbatim: true })).map((a) => a.address);
};

/** Gives up on a name server that doesn't answer. */
export function withTimeout(lookup: LookupAll, ms = 5000): LookupAll {
  return (host) => {
    let timer: NodeJS.Timeout;
    const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('lookup timed out')), ms); });
    return Promise.race([lookup(host), late]).finally(() => clearTimeout(timer));
  };
}

export type UrlCheck = { ok: true; url: URL } | { ok: false; reason: string };

/** First check on the page link, for a clear message. The proxy repeats it on every connection. */
export async function checkPageUrl(
  raw: string,
  { lookup = lookupAll, allowPrivate = false }: { lookup?: LookupAll; allowPrivate?: boolean } = {},
): Promise<UrlCheck> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: 'The page link is not a valid web address. It should start with https://' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, reason: 'The page link must start with http:// or https://' };
  }
  if (url.username || url.password) return { ok: false, reason: 'The page link must not contain a username or password' };
  if (allowPrivate) return { ok: true, url };
  if (url.port !== '') return { ok: false, reason: 'The page link must use the standard web ports (80 or 443)' };
  let addresses: string[];
  try {
    addresses = await withTimeout(lookup)(url.hostname.replace(/^\[|\]$/g, ''));
  } catch {
    addresses = [];
  }
  if (addresses.length === 0) return { ok: false, reason: `Could not find the site ${url.hostname}. Check the spelling of the link` };
  if (!addresses.every(isPublicAddress)) {
    return {
      ok: false,
      reason: 'That page is on a private or local address, so this server cannot reach it. Use a deployed link, such as a preview URL',
    };
  }
  return { ok: true, url };
}

/** Local addresses are fine when the tool runs on your own machine, never on a hosted deployment. */
export function allowPrivateTargets(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.VERCEL) return false;
  return env.QA_ALLOW_PRIVATE_URLS === 'true' || env.NODE_ENV === 'development';
}
