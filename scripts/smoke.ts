// Checks a running copy of the site the way a visitor would use it.
//   npm run smoke -- https://your-deployment.vercel.app
import fs from 'node:fs';
import { falsePositives, missingBugs } from '../tests/helpers/answer-key';
import { designFromSvgFile } from '../tests/helpers/svg';
import type { QaResult } from '../src/lib/types';

const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
const hosted = !base.startsWith('http://localhost') || process.argv.includes('--hosted');
let failed = 0;
const report = (ok: boolean, name: string, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
};

const design = JSON.parse(fs.readFileSync('public/examples/mainit-pa-fixture/design.json', 'utf8'));
const ignore = ['Hero Illustration', 'Art/*', 'Banig Divider', 'Sun Mark'];

async function check(pageUrl: string, source: object = design) {
  const t0 = Date.now();
  // Kept outside the try so a check that stalls can still say how far it got.
  let status = 0;
  let text = '';
  let last: { type?: string; stage?: string; message?: string; error?: string; result?: QaResult } = {};
  try {
    const res = await fetch(`${base}/api/check`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ design: source, pageUrl, ignore }),
      signal: AbortSignal.timeout(100_000), // longer than the server's own 75 s limit
    });
    status = res.status;
    const decoder = new TextDecoder();
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) text += decoder.decode(chunk, { stream: true });
    last = JSON.parse(text.trim().split('\n').at(-1)!);
  } catch (e) {
    const stage = [...text.matchAll(/"stage":"(\w+)"/g)].at(-1)?.[1] ?? 'none';
    last = { error: `HTTP ${status}, ${(e as Error).name}, last stage: ${stage}, got: ${text.slice(0, 120)}` };
  }
  return { status, seconds: (Date.now() - t0) / 1000, last };
}

async function main() {
  for (const path of ['/', '/check', '/results/mainit-pa-fixture', '/demo/mainit-pa']) {
    const res = await fetch(base + path);
    report(res.status === 200, `GET ${path}`, String(res.status));
  }
  for (const label of ['first', 'second']) {
    const { seconds, last } = await check('demo');
    const found = last.result?.findings;
    const ok = !!found && missingBugs(found).length === 0 && falsePositives(found).length === 0;
    report(ok, `demo check (${label})`, found
      ? `${7 - missingBugs(found).length}/7 found, ${falsePositives(found).length} false, ${seconds.toFixed(1)} s ${falsePositives(found).join(' | ')}`
      : (last.message ?? last.error));
  }
  {
    const { seconds, last } = await check('demo', designFromSvgFile('fixtures/mainit-pa/figma-frame.svg'));
    const got = last.result?.findings.map((f) => `${f.property} ${f.design}`) ?? [];
    const missing = ['fill #5B2A87', 'gapBefore 23', 'fontSize 21', 'cornerRadius 12', 'offset 34,35', 'color #D2B48C', 'text Delivery'].filter((b) => !got.includes(b));
    // 15 on a normal machine. More would mean this browser measures text differently.
    report(!!last.result && missing.length === 0 && got.length <= 18, 'demo check from an SVG export', last.result ? `${7 - missing.length}/7 found, ${got.length} rows, ${seconds.toFixed(1)} s` : (last.message ?? last.error));
  }
  if (hosted) {
    for (const url of ['http://127.0.0.1/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/', 'http://2130706433/']) {
      const { status, last } = await check(url);
      report(status === 400 && /private or local/.test(last.error ?? ''), `refuses ${url}`, String(status));
    }
  }
  process.exit(failed ? 1 : 0);
}
void main();
