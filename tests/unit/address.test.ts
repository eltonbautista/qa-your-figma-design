import { describe, expect, it } from 'vitest';
import { allowPrivateTargets, checkPageUrl, isPublicAddress } from '@/lib/safety/address';

describe('isPublicAddress', () => {
  it.each([
    '0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1',
    '198.18.0.1', '224.0.0.1', '255.255.255.255', '::', '::1', 'fc00::1', 'fd12::1', 'fe80::1', 'fe80::1%en0', 'ff02::1',
    '::ffff:127.0.0.1', '::ffff:10.0.0.1', '::ffff:7f00:1', '64:ff9b::a00:1', '2002:7f00:1::', '2001:db8::1', 'not-an-ip', '',
  ])('refuses %s', (ip) => expect(isPublicAddress(ip)).toBe(false));

  it.each(['8.8.8.8', '93.184.216.34', '172.32.0.1', '2606:4700::1111', '::ffff:8.8.8.8'])('allows %s', (ip) =>
    expect(isPublicAddress(ip)).toBe(true));
});

describe('checkPageUrl', () => {
  const lookup = (...ips: string[]) => async () => ips;
  const reason = async (url: string, opts = {}) => {
    const r = await checkPageUrl(url, opts);
    return r.ok ? 'ok' : r.reason;
  };

  it('refuses other schemes, ports and credentials', async () => {
    expect(await reason('ftp://x.com')).toMatch(/http/);
    expect(await reason('file:///etc/passwd')).toMatch(/http/);
    expect(await reason('example.com')).toMatch(/https:\/\//);
    expect(await reason('http://example.com:8080')).toMatch(/ports/);
    expect(await reason('http://u:p@example.com')).toMatch(/username/);
  });

  it.each(['http://2130706433/', 'http://0x7f.1/', 'http://017700000001/', 'http://[::1]/', 'http://169.254.169.254/latest'])(
    'refuses %s, however it is spelled', async (url) => expect(await reason(url)).toMatch(/private or local/));

  it('checks every address a name resolves to', async () => {
    expect(await reason('http://internal.test', { lookup: lookup('10.0.0.5') })).toMatch(/private/);
    expect(await reason('http://mixed.test', { lookup: lookup('8.8.8.8', '10.0.0.5') })).toMatch(/private/);
    expect(await reason('https://example.com/x', { lookup: lookup('93.184.216.34') })).toBe('ok');
  });

  it('explains a name that does not resolve', async () => {
    const fail = async () => { throw new Error('ENOTFOUND'); };
    expect(await reason('https://typo.example', { lookup: fail })).toMatch(/Could not find the site typo\.example/);
  });
});

it('local addresses are never allowed on Vercel', () => {
  const env = (e: Record<string, string>) => e as unknown as NodeJS.ProcessEnv;
  expect(allowPrivateTargets(env({ NODE_ENV: 'development' }))).toBe(true);
  expect(allowPrivateTargets(env({ NODE_ENV: 'production' }))).toBe(false);
  expect(allowPrivateTargets(env({ QA_ALLOW_PRIVATE_URLS: 'true' }))).toBe(true);
  expect(allowPrivateTargets(env({ QA_ALLOW_PRIVATE_URLS: 'true', VERCEL: '1' }))).toBe(false);
});
