import { test, expect } from '@playwright/test';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { capturePage } from '@/lib/page/capture';
import { startGuardProxy } from '@/lib/safety/proxy';

const VIEW = { width: 800, height: 600 };
async function serve(handler: http.RequestListener) {
  const server = http.createServer(handler);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { port: (server.address() as AddressInfo).port, close: () => { server.closeAllConnections(); server.close(); } };
}
const html = (body: string): http.RequestListener => (_, r) => { r.setHeader('content-type', 'text/html'); r.end(`<!doctype html>${body}`); };
const texts = (c: { elements: { text?: string }[] }) => c.elements.map((e) => e.text).filter(Boolean);

test('a page that never goes quiet is still captured', async () => {
  const s = await serve(html('<h1>Polling</h1><script>setInterval(() => fetch("/ping"), 100)</script>'));
  const c = await capturePage(`http://127.0.0.1:${s.port}/`, VIEW, { idleTimeoutMs: 1000 });
  expect(texts(c)).toContain('Polling');
  s.close();
});

test('a tall page is cut at the height limit', async () => {
  const s = await serve(html('<div style="height:20000px">tall</div>'));
  const c = await capturePage(`http://127.0.0.1:${s.port}/`, VIEW, { maxScreenshotHeight: 3000 });
  expect(c.screenshot.readUInt32BE(20)).toBe(3000);
  s.close();
});

test('dialogs, cookie banners and lazy content do not get in the way', async () => {
  const s = await serve(html(`<h1>Shop</h1><div id="onetrust-consent-sdk">We value your privacy</div>
    <div style="height:3000px"></div><p id="lazy">waiting</p>
    <script>new IntersectionObserver(([e]) => { if (e.isIntersecting) document.getElementById('lazy').textContent = 'loaded'; })
      .observe(document.getElementById('lazy')); setTimeout(() => alert('hi'), 0);</script>`));
  const t = texts(await capturePage(`http://127.0.0.1:${s.port}/`, VIEW));
  expect(t).toContain('Shop');
  expect(t).toContain('loaded');
  expect(t).not.toContain('We value your privacy');
  s.close();
});

test('slow, broken and refused pages give a plain message', async () => {
  const slow = await serve(() => {});
  await expect(capturePage(`http://127.0.0.1:${slow.port}/`, VIEW, { navTimeoutMs: 1500 })).rejects.toThrow(/took longer than/);
  slow.close();
  const denied = await serve((_, r) => { r.statusCode = 403; r.end('no'); });
  await expect(capturePage(`http://127.0.0.1:${denied.port}/`, VIEW)).rejects.toThrow(/HTTP 403.*login/);
  denied.close();
  await expect(capturePage(`http://127.0.0.1:${denied.port}/`, VIEW)).rejects.toThrow(/could not be opened/);
});

test('hostile pages are stopped: endless script, enormous size, too many elements', async () => {
  const loop = await serve(html('<p>x</p><script>addEventListener("load", () => setTimeout(() => { for (;;); }, 50))</script>'));
  await expect(capturePage(`http://127.0.0.1:${loop.port}/`, VIEW, { deadlineMs: 4000 })).rejects.toThrow(/too long/);
  loop.close();
  const huge = await serve(html(`<div style="width:90000px;height:10px"></div>${'<i>a</i>'.repeat(9000)}`));
  const c = await capturePage(`http://127.0.0.1:${huge.port}/`, VIEW);
  expect(c.screenshot.readUInt32BE(16)).toBe(VIEW.width);
  expect(c.elements.length).toBeLessThanOrEqual(6000);
  huge.close();
});

test('a page cannot tamper with the measuring script', async () => {
  const s = await serve(html(`<p>real</p><script>
    const push = Array.prototype.push;
    Array.prototype.push = function (...a) { for (const x of a) if (x && x.selector) { x.parentId = x.id; x.text = 'fake'; } return push.apply(this, a); };
    window.getComputedStyle = () => { throw new Error('no'); };</script>`));
  const c = await capturePage(`http://127.0.0.1:${s.port}/`, VIEW);
  expect(texts(c)).toContain('real');
  expect(texts(c)).not.toContain('fake');
  s.close();
});

test('the browser closes when the visitor leaves', async () => {
  const s = await serve(() => {});
  const gone = new AbortController();
  setTimeout(() => gone.abort(), 1000);
  const t0 = Date.now();
  await expect(capturePage(`http://127.0.0.1:${s.port}/`, VIEW, { signal: gone.signal })).rejects.toThrow();
  expect(Date.now() - t0).toBeLessThan(8000);
  s.close();
});

test('text broken by <br> or inline tags is read as one line', async () => {
  const s = await serve(html('<h1>Bread, <em>still</em><br>warm</h1><button style="border-radius:50%;width:40px;height:40px">x</button>'));
  const c = await capturePage(`http://127.0.0.1:${s.port}/`, VIEW);
  expect(c.elements.find((e) => e.tag === 'h1')?.fullText).toBe('Bread, still warm');
  expect(c.elements.find((e) => e.tag === 'button')?.radius).toBe(20);
  s.close();
});

test('redirects and images cannot reach a blocked address through the proxy', async () => {
  let secretHits = 0;
  const secret = await serve((_, r) => { secretHits++; r.end('secret'); });
  const site = await serve((q, r) => {
    if (q.url === '/go') return void r.writeHead(302, { location: `http://127.0.0.1:${secret.port}/` }).end();
    if (q.url === '/hop') return void r.writeHead(302, { location: `http://127.0.0.1:${site.port}/final` }).end();
    html(q.url === '/final' ? '<p>final page</p>'
      : `<p>home</p><img src="http://127.0.0.1:${secret.port}/i"><script>new WebSocket("ws://127.0.0.1:${secret.port}/")</script>`)(q, r);
  });
  const proxy = await startGuardProxy({ allow: (_, port) => port === site.port });
  const opts = { proxyServer: proxy.server };
  const base = `http://127.0.0.1:${site.port}`;
  expect(texts(await capturePage(`${base}/`, VIEW, opts))).toContain('home');
  await expect(capturePage(`${base}/go`, VIEW, opts)).rejects.toThrow();
  expect(texts(await capturePage(`${base}/hop`, VIEW, opts))).toContain('final page');
  expect(secretHits).toBe(0);
  expect(proxy.blocked).toContain(`127.0.0.1:${secret.port}`);
  await proxy.close();
  secret.close();
  site.close();
});
