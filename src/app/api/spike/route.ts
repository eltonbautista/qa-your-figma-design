// THROWAWAY spike (branch spike/vercel-chromium). Never merged.
// Answers: does serverless Chromium run a full demo comparison on Vercel Hobby,
// how long does it take, how much CPU does it use, and do bundled fonts work.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium as playwright } from 'playwright-core';
import Chromium from '@sparticuz/chromium';
import { normalizeFigma, MAINIT_IGNORE } from '@/lib/figma/normalize';
import { collectElements, normalizeFamily } from '@/lib/page/collect';
import { pairElements } from '@/lib/compare/pair';
import { compareElements } from '@/lib/compare/rules';
import { suppressKnockOn } from '@/lib/compare/suppress';
import { fitToSize, pixelDiff } from '@/lib/diff';
import { explainWithTemplates } from '@/lib/explain/templates';
import type { Category, Finding, PageElement } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const DEMO_URL = 'https://qa-your-figma-design.vercel.app/demo/mainit-pa';
const FIXTURE = path.join(process.cwd(), 'fixtures/mainit-pa');
const FONTS_DIR = path.join(process.cwd(), 'assets/fonts');
const CATEGORY: Record<number, Category> = {
  1: 'color', 2: 'spacing', 3: 'typography', 4: 'radius', 5: 'position', 6: 'color', 7: 'text',
};

let warm = false;

function vmCpuMs(): number | null {
  try {
    const line = fs.readFileSync('/proc/stat', 'utf8').split('\n')[0];
    const [, user, nice, system, , , irq, softirq, steal] = line.trim().split(/\s+/).map(Number);
    return (user + nice + system + irq + softirq + (steal || 0)) * 10;
  } catch {
    return null;
  }
}

function vmUsedMb(): number | null {
  try {
    const info = fs.readFileSync('/proc/meminfo', 'utf8');
    const kb = (k: string) => Number(info.match(new RegExp(`^${k}:\\s+(\\d+)`, 'm'))?.[1] ?? NaN);
    return Math.round((kb('MemTotal') - kb('MemAvailable')) / 1024);
  } catch {
    return null;
  }
}

/** Own fontconfig file: our Liberation fonts plus metric-compatible aliases for common system fonts. */
function writeFontConfig(): string {
  const dir = path.join(os.tmpdir(), 'qa-fonts');
  fs.mkdirSync(dir, { recursive: true });
  const alias = (from: string, to: string) =>
    `<alias binding="same"><family>${from}</family><accept><family>${to}</family></accept></alias>`;
  const prefer = (generic: string, to: string) => `<alias><family>${generic}</family><prefer><family>${to}</family></prefer></alias>`;
  const conf = `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>
<dir>${FONTS_DIR}</dir><dir>/tmp/fonts</dir><cachedir>/tmp/fonts-cache/</cachedir>
${alias('Arial', 'Liberation Sans')}${alias('Helvetica', 'Liberation Sans')}${alias('Helvetica Neue', 'Liberation Sans')}
${alias('Times New Roman', 'Liberation Serif')}${alias('Times', 'Liberation Serif')}
${alias('Courier New', 'Liberation Mono')}${alias('Courier', 'Liberation Mono')}
${prefer('sans-serif', 'Liberation Sans')}${prefer('serif', 'Liberation Serif')}${prefer('monospace', 'Liberation Mono')}${prefer('system-ui', 'Liberation Sans')}
</fontconfig>`;
  const file = path.join(dir, 'fonts.conf');
  fs.writeFileSync(file, conf);
  return file;
}

export async function GET(request: Request): Promise<Response> {
  const cold = !warm;
  warm = true;
  const useFonts = new URL(request.url).searchParams.get('fonts') !== '0';
  const t0 = Date.now();
  const cpu0 = process.cpuUsage();
  const vm0 = vmCpuMs();
  const timings: Record<string, number> = {};
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'figma-nodes.json'), 'utf8'));
    const image = fs.readFileSync(path.join(FIXTURE, 'figma-frame.png'));
    const expected = JSON.parse(fs.readFileSync(path.join(FIXTURE, 'expected.json'), 'utf8')) as {
      bugs: { id: number; nodeId: string }[];
      unlisted: { nodeId: string }[];
    };
    const { frame, elements: design, tokens } = normalizeFigma(raw, '1:198', MAINIT_IGNORE);
    const width = Math.round(frame.width);
    const height = Math.round(frame.height);

    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) if (typeof v === 'string') env[k] = v;
    if (useFonts) env.FONTCONFIG_FILE = writeFontConfig();
    const browser = await playwright.launch({
      args: Chromium.args,
      executablePath: await Chromium.executablePath(),
      env,
    });
    timings.launch = Date.now() - t0;
    let screenshot: Buffer;
    let page: PageElement[];
    let fontWidth: number;
    try {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
      const tab = await context.newPage();
      const tc = Date.now();
      await tab.goto(DEMO_URL, { waitUntil: 'networkidle', timeout: 30_000 });
      await tab.evaluate(() => document.fonts.ready);
      screenshot = await tab.screenshot({ fullPage: true });
      const src = `(() => { var __name = (f) => f; return (${collectElements.toString()})(${normalizeFamily.toString()}); })()`;
      page = (await tab.evaluate(src)) as PageElement[];
      timings.capture = Date.now() - tc;
      await tab.setContent('<span id="a" style="font:16px Arial">Hamburgefonstiv 0123456789</span>');
      fontWidth = await tab.evaluate(() => document.getElementById('a')!.getBoundingClientRect().width);
    } finally {
      await browser.close();
    }

    const tm = Date.now();
    const { pairs } = pairElements(design, page);
    const top = suppressKnockOn(compareElements(design, page, pairs, tokens), design);
    pixelDiff(fitToSize(image, width, height), fitToSize(screenshot, width, height));
    const explained = explainWithTemplates(top, tokens);
    timings.compare = Date.now() - tm;
    timings.total = Date.now() - t0;

    const findings: Finding[] = explained.findings;
    const onBug = (n: number) => {
      const node = expected.bugs.find((b) => b.id === n)!.nodeId;
      return findings.some((f) => f.figmaNodeId === node && f.category === CATEGORY[n]);
    };
    const allowed = new Set([...expected.bugs.map((b) => b.nodeId), ...expected.unlisted.map((u) => u.nodeId)]);
    const cpu = process.cpuUsage(cpu0);
    const vm1 = vmCpuMs();
    return Response.json({
      cold,
      useFonts,
      timingsMs: timings,
      cpuMs: { node: Math.round((cpu.user + cpu.system) / 1000), vm: vm0 !== null && vm1 !== null ? vm1 - vm0 : null },
      memoryMb: { nodeRss: Math.round(process.memoryUsage().rss / 1048576), vmUsed: vmUsedMb() },
      answerKey: {
        missing: expected.bugs.filter((b) => !onBug(b.id)).map((b) => b.id),
        falsePositives: findings.filter((f) => !allowed.has(f.figmaNodeId)).map((f) => `${f.id} ${f.design} → ${f.page}`),
        findings: findings.length,
      },
      fontWidth,
      node: process.version,
    });
  } catch (e) {
    return Response.json(
      { cold, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e), timingsMs: timings },
      { status: 500 },
    );
  }
}
