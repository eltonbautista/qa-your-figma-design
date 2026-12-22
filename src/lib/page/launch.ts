import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';

export interface LaunchOptions { proxyServer?: string }
export type Launch = (opts?: LaunchOptions) => Promise<Browser>;

const FONTS_DIR = path.join(process.cwd(), 'assets/fonts');

/** WebRTC could otherwise open UDP connections that skip the proxy. */
const NO_UDP = '--force-webrtc-ip-handling-policy=disable_non_proxied_udp';

/** Linux rounds letter widths to whole pixels unless told not to, which makes text and buttons a few pixels wider. */
const EXACT_TEXT = '--font-render-hinting=none';

/** The machine's own Playwright Chromium (`npx playwright install chromium`). */
export const launchLocalChromium: Launch = ({ proxyServer } = {}) =>
  chromium.launch({ args: [NO_UDP, EXACT_TEXT], ...(proxyServer ? { proxy: { server: proxyServer } } : {}) });

/**
 * Serverless images have no system fonts. Liberation has the same letter widths as Arial, Times New
 * Roman and Courier New, so text that uses those wraps where it would on a normal computer.
 */
export function fontConfig(fontsDir = FONTS_DIR): string {
  const same = (from: string, to: string) =>
    `<alias binding="same"><family>${from}</family><accept><family>${to}</family></accept></alias>`;
  const prefer = (generic: string, to: string) =>
    `<alias><family>${generic}</family><prefer><family>${to}</family></prefer></alias>`;
  return [
    '<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>',
    `<dir>${fontsDir}</dir><dir>/tmp/fonts</dir><cachedir>/tmp/fonts-cache/</cachedir>`,
    ...['Arial', 'Helvetica', 'Helvetica Neue'].map((f) => same(f, 'Liberation Sans')),
    ...['Times New Roman', 'Times', 'Georgia'].map((f) => same(f, 'Liberation Serif')),
    ...['Courier New', 'Courier'].map((f) => same(f, 'Liberation Mono')),
    prefer('sans-serif', 'Liberation Sans'),
    prefer('system-ui', 'Liberation Sans'),
    prefer('serif', 'Liberation Serif'),
    prefer('monospace', 'Liberation Mono'),
    '</fontconfig>',
  ].join('\n');
}

/** Flags in the package's defaults that weaken the browser and are not needed to take a screenshot. */
const DROP_FLAGS = new Set(['--disable-web-security', '--allow-running-insecure-content', "--headless='shell'"]);

/**
 * Unpacks Chromium once per server. The package returns the path as soon as the file exists, so a
 * second visitor arriving mid-unpack would otherwise start half a browser.
 */
let unpacked: Promise<string> | null = null;
async function chromiumPath(): Promise<string> {
  const { default: serverless } = await import('@sparticuz/chromium');
  unpacked ??= serverless.executablePath();
  return unpacked.catch((e) => {
    unpacked = null;
    throw e;
  });
}

/** Chromium built for serverless functions, used on Vercel. */
export const launchServerlessChromium: Launch = async ({ proxyServer } = {}) => {
  const { default: serverless } = await import('@sparticuz/chromium');
  const executablePath = await chromiumPath();
  const dir = path.join(os.tmpdir(), 'qa-fonts');
  fs.mkdirSync(dir, { recursive: true });
  const conf = path.join(dir, 'fonts.conf');
  fs.writeFileSync(conf, fontConfig());
  return chromium.launch({
    executablePath,
    args: [...serverless.args.filter((a) => !DROP_FLAGS.has(a)), NO_UDP],
    // Only what the browser needs. The function's own variables stay out of its reach.
    env: {
      HOME: os.tmpdir(),
      PATH: process.env.PATH ?? '',
      LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH ?? '',
      FONTCONFIG_FILE: conf,
    },
    ...(proxyServer ? { proxy: { server: proxyServer } } : {}),
  });
};

export const defaultLaunch: Launch = (opts) => (process.env.VERCEL ? launchServerlessChromium : launchLocalChromium)(opts);
