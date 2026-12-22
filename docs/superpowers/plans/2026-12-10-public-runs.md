# Public Runs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let recruiters run the live Mainit Pa! demo with one click, and let anyone compare their own Figma frame against a public page on the hosted site, at $0 on Vercel Hobby.

**Architecture:** `runQa` stops touching env and disk and returns the result and images. A public run service picks the Figma source (bundled fixture, the user's token, or a stored earlier run), reserves budget in Upstash Redis, captures the page through serverless Chromium (with all browser traffic sent through an address-checking local proxy for user-supplied URLs), and saves the run to Vercel Blob under an unguessable ID that carries its expiry date. `/r/[id]` renders stored runs with the existing viewer. `/results/[slug]` stays static.

**Tech Stack:** Next.js 16 App Router, TypeScript, `playwright-core` (pinned to the `@playwright/test` version, 1.65.1), `@sparticuz/chromium`, `@vercel/blob`, `@upstash/redis`, Vitest, Playwright Test, Vercel Hobby (cron, Fluid compute).

**Spec:** `docs/superpowers/specs/2026-12-10-public-runs-design.md`. Read it with this plan.

## Global Constraints

- **Learning log:** every task ends with the `CLAUDE.md` routine:
  1. Append a `docs/build-log.md` entry (Task, What was built, Key decisions, Concepts to know, Interview check, Files changed).
  2. Print a 3–5 line summary.
  3. Commit the code and the entry together.

  With subagents, the main session writes the entry after review.
- **Branches:** work on `feat/public-runs`. Task 0's spike lives on `spike/vercel-chromium` and is never merged.
- **Costs:** $0. No paid plan, no card, no paid API. Public mode always explains with `explainWithTemplates`.
- **Tokens:** a user's Figma token is used only for `fetchFigmaNodes` / `fetchFigmaImage` in that request. Never store, log, return or put it in a URL. Trim it; it must be 1–200 characters.
- **Comparison logic:** `src/lib/compare/*` and `TOLERANCE` don't change. Both answer keys (Mainit Pa! 7/0, pricing card 4/0) must keep passing.
- **Saved examples stay independent:** `/results/[slug]`, `/` and `src/lib/examples.ts` never import from `src/lib/runs/*` or `src/lib/limits/*`.
- **Run ID:** `` `${YYYYMMDD expiry}-${26 chars [a-z2-7]}` `` (128 random bits, base32 lowercase, no padding). `RUN_ID_RE = /^\d{8}-[a-z2-7]{26}$/` (35 chars, so it also passes the pipeline's slug regex).
  - Expiry is 14 days after creation (UTC date). A re-run takes its source run's expiry date.
  - A run is expired when its expiry date is on or before today (UTC).
- **Uploads per run:** `own` 5, `demo` 3, `rerun` 3.
- **Budgets** (Blob uploads, before Task 0's `CAP_SCALE`):

  | Budget | Monthly | Daily |
  |---|---|---|
  | `demo` | 300 | 20 |
  | `public` (own page + re-run) | 640 | 42 |

  Per IP: demo 3/hour; public 3/hour and 6/day. Reset on UTC hour, day and month.
- **Fail closed:** if the counter store throws, refuse the run (503).
- **Blocked addresses** (`isPublicAddress` false):
  - IPv4: `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`
  - IPv6: `::/128`, `::1/128`, `64:ff9b::/96`, `100::/64`, `2001:db8::/32`, `fc00::/7`, `fe80::/10`, `ff00::/8`
  - IPv4-mapped IPv6 (`::ffff:a.b.c.d`) is unwrapped and checked as IPv4.
- **Allowed ports:** 80 and 443 only, for the page URL and every proxied request.
- **Limits:**

  | Limit | Value |
  |---|---|
  | Navigation timeout | 30 s |
  | Network-idle wait | 10 s, then continue after `load` + 500 ms |
  | Screenshot height | 10,000 px |
  | Frame size (public mode) | 4,000 × 12,000 px |
  | Figma image | 20 MB |
  | Ignore list | ≤ 50 names, each ≤ 100 chars |
  | `/api/run` `maxDuration` | 120 s |
- **Env vars:**

  | Variable | Purpose |
  |---|---|
  | `QA_RUN_MODE` | `off` (default), `local` or `public` |
  | `QA_IP_SALT` | Required in public mode |
  | `CRON_SECRET` | Protects the cleanup cron |
  | `BLOB_READ_WRITE_TOKEN` | Set by the Blob store |
  | `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`, or `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Set by the Upstash integration |
  | `QA_FAKE_SERVICES=1` | Tests only. Swaps in an in-memory counter and a temp-dir store. It throws if `VERCEL` is set. |
- **User-facing copy** (exact):
  - Notice: "Results are deleted after 14 days. Anyone with the link can view this result."
  - Token notice: "Your token is sent to this server for this one run and is not stored."
  - Page URL hint: "Must be publicly reachable. Pages on localhost or behind a login can't be checked here."
  - Demo paused: "Live runs are paused for today." plus a link "Here's the saved result" to `/results/mainit-pa-fixture`.

## Review Focus

1. **Ordinary redirects** (http→https, apex→www, trailing slash) on a user's page must still be followed through the guard proxy. Only redirects to blocked addresses are cut. Tested in Task 3 (`an allowed redirect is followed`).
2. **A page that never finishes loading** (hung server, endless polling) must end with a clear message within the budget, not a function timeout. Tested in Task 2 (`never-idle page`) and Task 7 (`navigation timeout message`).
3. **A Figma link to a huge frame or a whole page** must be refused before Chromium launches, with the size in the message. Tested in Task 1 (`maxFrame`).
4. **Double-clicking Run** must not start two runs. The button is disabled while busy. Tested in Task 9.
5. **A pasted token with spaces or a trailing newline** must work. Tested in Task 7 (`token is trimmed`).

## File Structure

```
src/lib/run-mode.ts                    runMode, fakeServices (T1)
src/lib/pipeline.ts                    runQa returns RunQaOutput (T1)
src/lib/local-output.ts                writeRunToDir (T1)
src/lib/page/capture.ts                CaptureOptions (T2)
src/lib/page/launch.ts                 Launch, launchLocalChromium, launchServerlessChromium, BUNDLED_FONTS (T2)
assets/fonts/                          Liberation Sans/Serif/Mono .ttf + OFL.txt (T2)
src/lib/safety/address.ts              isPublicAddress, checkPageUrl (T3)
src/lib/safety/proxy.ts                startGuardProxy (T3)
src/lib/figma/client.ts                FigmaError, image cap (T4)
src/lib/figma/errors.ts                figmaMessage (T4)
src/lib/runs/id.ts                     run IDs and expiry (T5)
src/lib/runs/store.ts                  RunStore, BlobStore, FileStore, getStore (T5)
src/lib/runs/save.ts                   StoredRun, saveRun, loadRun, loadFigmaSource (T5)
src/lib/runs/cleanup.ts                cleanupExpired (T5)
src/app/api/cron/cleanup/route.ts      cron endpoint (T5)
vercel.json                            cron schedule (T5)
src/lib/limits/budgets.ts              BUDGETS, PER_IP, CAP_SCALE (T6)
src/lib/limits/counter.ts              Counter, MemoryCounter, UpstashCounter, getCounter (T6)
src/lib/limits/caps.ts                 reserveRun, hashIp, clientIp (T6)
src/lib/runs/public-run.ts             runPublic (T7)
src/app/api/run/route.ts               local + public modes (T1, T7)
src/app/api/test-store/[...path]/route.ts  serves FileStore files under fakes (T8)
src/components/CompareView.tsx, ResultsViewer.tsx   images prop (T8)
src/app/r/[id]/page.tsx (+ .module.css)             stored-run viewer (T8)
src/components/RerunButton.tsx         (T8)
src/components/RunLiveButton.tsx, PublicRunForm.tsx (T9)
src/app/page.tsx, src/app/run/page.tsx, src/app/results/[slug]/page.tsx  entry points (T9)
playwright.config.ts                   webServer env for public + fakes (T8)
```

---

### Task 0: Spike — serverless Chromium on Vercel (throwaway, gate) (~2h + waits)

Run in the main session, because it needs the user. Nothing from the spike branch is merged. Only its measurements are.

**Files (on `spike/vercel-chromium`, branched from `feat/public-runs`):**
- Create: `src/app/api/spike/route.ts`, `scripts/spike-figma-scope.ts`, `scripts/spike-bundle-size.ts`
- Modify: `package.json` (add `playwright-core@1.65.1`, `@sparticuz/chromium`), `next.config.ts` (`serverExternalPackages`, `outputFileTracingIncludes` for `/api/spike`: `node_modules/@sparticuz/chromium/bin/**`, `fixtures/mainit-pa/**`, `assets/fonts/**`)
- Then on `feat/public-runs`: `DECISIONS.md` (entry 12), `docs/build-log.md`

- [ ] **Step 1: Write `GET /api/spike`** (`maxDuration = 120`)

  It launches `@sparticuz/chromium` through `playwright-core`, registers the Liberation fonts, and runs a full demo comparison in memory:
  1. `normalizeFigma` on the bundled fixture with `MAINIT_IGNORE`
  2. capture `https://qa-your-figma-design.vercel.app/demo/mainit-pa` with the existing `buildEvaluateSource()`
  3. `pairElements` → `compareElements` → `suppressKnockOn` → `fitToSize` / `pixelDiff` → `explainWithTemplates`

  It returns this JSON:
  - `{ cold }`: a module-level flag
  - `timingsMs: { launch, capture, compare, total }`
  - `cpuMs: { node, vm }`: `node` from `process.cpuUsage()`; `vm` from the user+system jiffies delta in `/proc/stat` × 10
  - `answerKey: { missing, falsePositives }`: computed with the logic from `tests/helpers/answer-key.ts`, copied inline
  - `fontWidth`: the width of `<span style="font:16px Arial">Hamburgefonstiv 0123456789</span>`, set with `page.setContent`

  Locally, measure the same span with `playwright-core` on macOS (real Arial) and note the number.
- [ ] **Step 2: Write `scripts/spike-bundle-size.ts`.** After `next build`, it sums the bytes of the files listed in `.next/server/app/api/spike/route.js.nft.json` and prints MB. Run it. Expected: under 250 MB.
- [ ] **Step 3: Write `scripts/spike-figma-scope.ts --url <figma frame url>`.** It reads `FIGMA_TOKEN` from `.env.local`, calls `GET /v1/files/:key/nodes` and `GET /v1/images/:key`, and prints only the two HTTP status codes.
- [ ] **Step 4: Push `spike/vercel-chromium`** (the user approved pushing a spike branch). Hand off to the user with written steps:
  1. Open `<preview URL>/api/spike` once (cold), then 4 more times. Paste the 5 JSON results.
  2. If it fails with Fluid compute on: Project → Settings → Functions → turn Fluid compute off, redeploy, retry. Record the setting.
  3. About 30 minutes later, read Usage for the 5 calls: Active CPU and provisioned memory. Also note how much of each Hobby allowance other projects on the account use this month.
  4. Create a Figma token with only "File content: read-only" and the shortest expiry, and put it in `.env.local` as `FIGMA_TOKEN`. Then I run `npx tsx scripts/spike-figma-scope.ts --url <the pricing-card frame URL>`.
- [ ] **Step 5: Apply the pass line** (spec, Testing). All must hold:
  - Chromium runs
  - warm `total` ≤ 30 s and cold ≤ 45 s (under 60 s is allowed with copy changed to the measured times)
  - Active CPU per run ≤ 20 s
  - `answerKey.missing` and `answerKey.falsePositives` are both empty
  - both Figma statuses are 200

  If any fails: **stop, and bring the numbers and the container fallback to the user.**
- [ ] **Step 6: Compute `CAP_SCALE`:**

  `CAP_SCALE = min(1, (7200 × (1 − otherShare)) / (cpuPerRun × 313))`

  313 is the most runs the budgets allow in a month: 300/3 + 640/3, rounded down. `cpuPerRun` is dashboard Active CPU ÷ 5, cross-checked against `cpuMs.vm`. Check that `floor(20 × CAP_SCALE / 3) ≥ 2` (at least 2 demo runs a day).
- [ ] **Step 7: On `feat/public-runs`, record DECISIONS.md entry 12.** It holds the timings, CPU, bundle MB, Fluid compute setting, font width (local vs hosted, which must match within 1 px), the font-loading method that worked, `CAP_SCALE`, `otherShare`, and the measured "usually N–M seconds" copy. Then write the build-log entry and commit.

**Produces:** `CAP_SCALE`, the run-time copy, the font method and the Fluid compute setting, all in DECISIONS.md #12, for Tasks 2, 6 and 9.

---

### Task 1: Pipeline returns data, `QA_RUN_MODE`, token as a parameter (~1.5h)

**Files:**
- Create: `src/lib/run-mode.ts`, `src/lib/local-output.ts`, `src/lib/user-error.ts`
- Modify: `src/lib/pipeline.ts`, `src/lib/figma/normalize.ts` (not-a-frame check only), `src/lib/page/capture.ts` (adds an empty `export interface CaptureOptions {}` and an optional third `opts` parameter, filled in by Task 2), `scripts/qa.ts`, `src/app/api/run/route.ts`, `src/app/run/page.tsx`, `src/app/page.tsx` (the `QA_ALLOW_RUNS` footnote becomes `runMode() === 'local'`), `.env.example`, `README.md` (env section only)
- Test: `tests/unit/run-mode.test.ts`, `tests/unit/pipeline.test.ts`, `tests/unit/local-output.test.ts`, `tests/unit/run-route.test.ts`, `tests/e2e/answer-key.spec.ts`, `tests/e2e/practice-key.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  // run-mode.ts
  export type RunMode = 'off' | 'local' | 'public';
  export function runMode(env?: NodeJS.ProcessEnv): RunMode;      // anything but 'local'/'public' → 'off'
  export function fakeServices(env?: NodeJS.ProcessEnv): boolean;  // QA_FAKE_SERVICES === '1'; throws if VERCEL is set
  // pipeline.ts
  export type FigmaSource = { raw: unknown; image: Buffer };
  export interface RunQaOptions {
    slug: string; figmaUrl: string; pageUrl: string;
    figma: FigmaSource | { token: string };
    ignore?: string[]; explain?: ExplainFn; capture?: CaptureOptions;  // passed straight to capturePage
    maxFrame?: { width: number; height: number };
  }
  export interface RunQaOutput { result: QaResult; images: { figma: Buffer; page: Buffer; diff: Buffer }; figmaRaw: unknown }
  export async function runQa(opts: RunQaOptions): Promise<RunQaOutput>;
  // local-output.ts
  export function writeRunToDir(out: RunQaOutput, dir: string): void;  // result.json (2-space JSON + '\n') + figma/page/diff.png
  // user-error.ts: errors whose message is safe and meant for the user (frame limit, not a frame, image too large)
  export class UserFacingError extends Error {}
  ```
- The frame-limit error and the not-a-frame error are `UserFacingError`s:
  - Not a frame: `normalizeFigma` throws it when the node has no `absoluteBoundingBox` (for example a Figma page/canvas), with `'That link points to a Figma page, not a frame. Select a frame and copy its link.'`

- [ ] **Step 1: Write the failing tests.**
  - `run-mode.test.ts`:
    - `runMode({})` → `'off'`; `'local'` → `'local'`; `'public'` → `'public'`; `'PUBLIC'` and `'true'` → `'off'`
    - `fakeServices({ QA_FAKE_SERVICES: '1' })` → `true`
    - `fakeServices({ QA_FAKE_SERVICES: '1', VERCEL: '1' })` throws `/not allowed on Vercel/`
  - `pipeline.test.ts`:
    - **`uses the token it is given, not FIGMA_TOKEN`:** set `process.env.FIGMA_TOKEN = 'env-token'`, stub `fetch` to return 403, call `runQa({ …, figma: { token: 'form-token' } })`. Expect a rejection, and every `fetch` call's `X-Figma-Token` is `'form-token'`.
    - **`maxFrame refuses a large frame before capture`:** use the Mainit Pa! fixture and `maxFrame: { width: 100, height: 100 }`. Expect a rejection with a `UserFacingError` whose message is `'Frame is 1440×2570 px; the limit is 100×100 px'`.
    - **`a page link is refused as not a frame`:** call `normalizeFigma` on a raw response whose node is `{ type: 'CANVAS', children: [] }`, with no `absoluteBoundingBox`. It throws a `UserFacingError` with the not-a-frame text.
  - `local-output.test.ts`: `writeRunToDir` writes exactly `result.json`, `figma.png`, `page.png`, `diff.png`, and `result.json` parses back to `out.result`.
  - `run-route.test.ts`:
    - Replace `QA_ALLOW_RUNS = 'true'` with `QA_RUN_MODE = 'local'`, set `FIGMA_TOKEN = 'tok'`, and mock `@/lib/local-output`.
    - The 200 test expects `runQa` called with `{ slug: 'ok', figmaUrl, pageUrl, ignore: ['Logo','Hero'], figma: { token: 'tok' } }` and `writeRunToDir` called with `public/examples/ok`.
    - A new test: local mode without `FIGMA_TOKEN` → 500 `'FIGMA_TOKEN is not set: add it to .env.local to fetch from Figma'`.
    - `'403 when mode is off'` replaces `'403 when QA_ALLOW_RUNS unset'`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/run-mode.test.ts tests/unit/pipeline.test.ts tests/unit/local-output.test.ts tests/unit/run-route.test.ts`. Expected: FAIL (missing modules or old signature).
- [ ] **Step 3: Implement.**
  - `runQa` validates the slug as today, then fetches with `opts.figma.token` when given. It checks `maxFrame` after `normalizeFigma` and before `capturePage`, and returns `RunQaOutput` without writing files.
  - The CLI and the local route read `FIGMA_TOKEN` themselves and call `writeRunToDir`.
  - The `/run` page shows the local form only when `runMode() === 'local'`.
  - Add `QA_RUN_MODE=` to `.env.example` and remove `QA_ALLOW_RUNS`.
- [ ] **Step 4: Update the e2e answer-key and practice-key specs.** Destructure `{ result }` from `runQa` and call `writeRunToDir(out, outDir)` before the existing file checks. Run `npm test && npm run e2e -- answer-key practice-key`. Expected: PASS, logs `found 7/7, FP 0` and `found 4/4, FP 0`.
- [ ] **Step 5: Run the CLI once offline:** `npm run qa -- --figma "https://www.figma.com/design/EwUt6aOlPH32JWYOH5Xr6Z/Untitled?node-id=1-198" --page http://localhost:3100/demo/mainit-pa --slug cli-check --fixture fixtures/mainit-pa --ignore "Hero Illustration,Art/*,Banig Divider,Sun Mark" --out /tmp/qa-cli-check`, with the app served on 3100. Expected: the summary prints and 4 files are written. Don't commit `/tmp` output.
- [ ] **Step 6: Build-log entry, then commit.**

---

### Task 2: Capture options and the serverless launcher (~1.5h)

**Files:**
- Create: `src/lib/page/launch.ts`, `assets/fonts/` (Liberation 2.x: Sans Regular/Bold/Italic/BoldItalic, Serif Regular/Bold, Mono Regular/Bold, plus `OFL.txt`)
- Modify: `src/lib/page/capture.ts`, `package.json` (`playwright-core` = `@playwright/test`'s exact version, `@sparticuz/chromium` per DECISIONS #12), `next.config.ts` (`serverExternalPackages: ['@sparticuz/chromium', 'playwright-core']`; `outputFileTracingIncludes['/api/run']`: chromium `bin/**`, `assets/fonts/**`, `fixtures/mainit-pa/figma-nodes.json`, `fixtures/mainit-pa/figma-frame.png`)
- Test: `tests/e2e/capture-limits.spec.ts`, `tests/unit/launch.test.ts`, and the existing `tests/e2e/capture.spec.ts` unchanged

**Interfaces:**
- Produces:
  ```ts
  // launch.ts
  export type Launch = (opts?: { proxy?: { server: string } }) => Promise<Browser>;  // Browser from 'playwright-core'
  export const launchLocalChromium: Launch;       // playwright-core chromium.launch({ proxy })
  export const launchServerlessChromium: Launch;  // dynamic-imports @sparticuz/chromium; executablePath, args, headless, fonts, proxy
  export const BUNDLED_FONTS: string[];           // absolute paths of the .ttf files
  // capture.ts
  export interface CaptureOptions {
    launch?: Launch;              // default launchLocalChromium
    proxyServer?: string;         // forwarded to launch as { proxy: { server } }
    navTimeoutMs?: number;        // default 30_000
    idleTimeoutMs?: number;       // default 10_000
    maxScreenshotHeight?: number; // default 10_000
  }
  export async function capturePage(url: string, viewport: { width: number; height: number }, opts?: CaptureOptions): Promise<{ screenshot: Buffer; elements: PageElement[] }>;
  ```
  `runQa` passes `opts.capture` through.

- [ ] **Step 1: Write the failing tests.**
  - `capture-limits.spec.ts` starts its own `node:http` servers on `127.0.0.1:0`:
    - **`never-idle page is captured within 15 s`:** the page polls `fetch('/ping')` every 100 ms. `capturePage` resolves in under 15,000 ms, and the elements include the page's heading text.
    - **`tall page is cut at maxScreenshotHeight`:** a 20,000 px tall body with `maxScreenshotHeight: 5000` gives `screenshot.readUInt32BE(20) <= 5000`.
    - **`alert dialog does not block capture`:** `<script>alert('hi')</script>` resolves.
    - **`navigation timeout rejects`:** a server that never responds, with `navTimeoutMs: 2000`, rejects within 5 s.
  - `launch.test.ts` mocks `playwright-core` and `@sparticuz/chromium`:
    - `launchServerlessChromium({ proxy: { server: 'http://127.0.0.1:9' } })` calls `chromium.launch` with `executablePath` (the mocked value), the sparticuz `args`, and `proxy: { server: 'http://127.0.0.1:9' }`.
    - It registers every `BUNDLED_FONTS` path with the font method recorded in DECISIONS #12 (`chromium.font` unless #12 says otherwise).
    - Every `BUNDLED_FONTS` file exists.
- [ ] **Step 2: Run** `npx vitest run tests/unit/launch.test.ts && npm run e2e -- capture-limits`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Navigate with `goto(url, { waitUntil: 'load', timeout: navTimeoutMs })`, then `waitForLoadState('networkidle', { timeout: idleTimeoutMs })` with the timeout swallowed, then wait 500 ms, then `document.fonts.ready`.
  - Use `newContext({ viewport, deviceScaleFactor: 1, acceptDownloads: false })`, and dismiss dialogs with `page.on('dialog', d => d.dismiss())`.
  - When `scrollHeight > maxScreenshotHeight`, take the screenshot with `fullPage: true` and `clip: { x: 0, y: 0, width, height: maxScreenshotHeight }`.
- [ ] **Step 4: Run** `npm test && npm run e2e -- capture capture-limits answer-key`. Expected: PASS (answer key still 7/0).
- [ ] **Step 5: Build-log entry, then commit.**

---

### Task 3: Address guard and guard proxy (~2h)

**Why a proxy and not only `page.route`:** the spec's guard must cover redirects. Playwright's docs for `page.route` say "the handler will only be called for the first url if the response is a redirect". A local forward proxy closes that gap:
- It sees every request, including redirect hops and WebSockets.
- It connects to the exact IP it checked, which also closes the spec's DNS-rebinding risk.
- Playwright already forces loopback traffic through a configured proxy (`shouldProxyLoopback` in `crBrowser`).

Record this as DECISIONS.md entry 13.

**Files:**
- Create: `src/lib/safety/address.ts`, `src/lib/safety/proxy.ts`
- Test: `tests/unit/address.test.ts`, `tests/unit/proxy.test.ts`, `tests/e2e/guard-proxy.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  // address.ts
  export function isPublicAddress(ip: string): boolean;               // node:net BlockList with the Global Constraints ranges
  export type LookupAll = (host: string) => Promise<string[]>;        // default: dns.promises.lookup(host, { all: true, verbatim: true })
  export type UrlCheck = { ok: true; url: URL } | { ok: false; reason: string };
  export async function checkPageUrl(raw: string, lookup?: LookupAll): Promise<UrlCheck>;
  // proxy.ts
  export interface GuardProxy { server: string; blocked: string[]; close(): Promise<void> }  // server = 'http://127.0.0.1:<port>'; blocked = 'host:port' strings
  export async function startGuardProxy(opts?: { lookup?: LookupAll; allow?: (ip: string, port: number) => boolean }): Promise<GuardProxy>;
  // default allow: (ip, port) => isPublicAddress(ip) && (port === 80 || port === 443)
  ```
- `checkPageUrl` reasons (exact):
  - `'Page URL must be a valid http(s) URL'`
  - `'Page URL must use port 80 or 443'`
  - `'Page URL must not contain a username or password'`
  - `'Page URL host could not be resolved'`
  - `'Page URL must be publicly reachable (it points to a private or local address)'`

  An IP-literal host skips DNS. **Every** resolved address must be public.

- [ ] **Step 1: Write the failing unit tests.**
  - `address.test.ts`:
    - `isPublicAddress` is false for `0.0.0.0`, `10.1.2.3`, `100.64.0.1`, `127.0.0.1`, `169.254.169.254`, `172.16.0.1`, `172.31.255.255`, `192.168.1.1`, `198.18.0.1`, `224.0.0.1`, `255.255.255.255`, `::`, `::1`, `fc00::1`, `fd12::1`, `fe80::1`, `ff02::1`, `::ffff:127.0.0.1`, `::ffff:10.0.0.1`, `::ffff:7f00:1`.
    - It is true for `8.8.8.8`, `93.184.216.34`, `172.32.0.1`, `2606:4700::1111`, `::ffff:8.8.8.8`.
    - `checkPageUrl`:
      - `ftp://x.com` → the http(s) reason
      - `http://example.com:8080` → the port reason
      - `http://u:p@example.com` → the credentials reason
      - `http://2130706433/`, `http://0x7f.1/`, `http://017700000001/` and `http://[::1]/` → the private reason
      - `http://internal.test` with lookup `['10.0.0.5']` → private
      - lookup `['8.8.8.8', '10.0.0.5']` → private
      - lookup throws → the unresolved reason
      - `https://example.com/x` with lookup `['93.184.216.34']` → `ok`
  - `proxy.test.ts` uses raw `node:net` clients and targets on `127.0.0.1:0`:
    - **`CONNECT to a blocked address gets 403 and is recorded`:** `CONNECT 10.0.0.1:443`. The reply starts `HTTP/1.1 403`, and `blocked` contains `'10.0.0.1:443'`.
    - **`CONNECT to an allowed target tunnels bytes`:** an echo server, with `allow` true only for its port. Bytes round-trip.
    - **`plain HTTP GET to an allowed target is forwarded`:** the body is `'ok'`.
    - **`plain HTTP GET to a blocked port gets 403`.**
    - **`looks the host up once per request`:** `rebind.test` → `['127.0.0.1']`. Expect `lookup` called once, and the target gets the connection.
- [ ] **Step 2: Write the failing e2e test `guard-proxy.spec.ts`.** Server A is the allowed port, server B the blocked one, both on `127.0.0.1`. Use `allow = (_, port) => port === A`.
  - **`redirects and subresources to blocked addresses never leave the browser`:**
    - Capture `http://127.0.0.1:A/`, whose page has `<img src="http://127.0.0.1:B/img">`, with `proxyServer`. Server B's request count is 0, and `blocked` includes `127.0.0.1:B`.
    - Capture `http://127.0.0.1:A/go` (302 → `http://127.0.0.1:B/secret`). B's count is still 0.
  - **`an allowed redirect is followed`:** `/hop` gives a 302 to `http://127.0.0.1:A/final`, and the elements include `'final page'`.
- [ ] **Step 3: Run** `npx vitest run tests/unit/address.test.ts tests/unit/proxy.test.ts && npm run e2e -- guard-proxy`. Expected: FAIL.
- [ ] **Step 4: Implement.**
  - `address.ts`: one `BlockList`, and unwrap `::ffff:` before checking.
  - `proxy.ts` is an `http.Server` on `127.0.0.1:0`.
    - `'connect'` event: parse `host:port`, look up all addresses, require every address to pass `allow`, then `net.connect` to the first address, reply `200 Connection Established` and pipe both ways.
    - `'request'` event, absolute-form URL: the same check, then `http.request` to the checked IP with the original `Host` header, piping the response back.
    - Blocked requests get a 403 with an empty body and are pushed to `blocked`.
    - `close()` destroys open sockets.
- [ ] **Step 5: Run the Step 3 command.** Expected: PASS.
- [ ] **Step 6: DECISIONS.md #13, build-log entry, commit.**

---

### Task 4: Figma errors, plain messages, image size cap (~1h)

**Files:**
- Create: `src/lib/figma/errors.ts`
- Modify: `src/lib/figma/client.ts`
- Test: `tests/unit/figma-errors.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // client.ts
  export class FigmaError extends Error { status: number; retryAfterSeconds: number | null }  // message stays `Figma API request failed with HTTP ${status}`
  export const MAX_FIGMA_IMAGE_BYTES = 20 * 1024 * 1024;
  // errors.ts
  export function figmaMessage(err: unknown): string | null;  // null for non-FigmaError
  ```
- `figmaMessage` copy:
  - 401/403: `This token can't read that file. Check the token has the "File content: read-only" scope and that you can open the file in Figma.`
  - 400/404: `Figma could not find that frame. Check that the link points to a frame (it should include node-id).`
  - 429 with `Retry-After`: `Your Figma API allowance is used up. Figma says try again in about ${wait}.` The wait is `N minutes` under 3,600 s, `N hours` under 172,800 s, otherwise `N days`, with N rounded up.
  - 429 without `Retry-After`: `Your Figma API allowance is used up. Try again later.`
  - Other statuses: `Figma returned an error (HTTP ${status}). Try again in a few minutes.`
  - An oversized image throws `new UserFacingError('The Figma frame image is too large to compare.')` (from Task 1).

- [ ] **Step 1: Write the failing tests** (stubbed `fetch`):
  - A 429 with `Retry-After: 396000` rejects with `FigmaError` `{ status: 429, retryAfterSeconds: 396000 }`, and `figmaMessage` → `'…try again in about 5 days.'`
  - 5,400 s → `about 2 hours`; 600 s → `about 10 minutes`; no header → the "Try again later." text.
  - 401, 403, 400, 404 and 500 map to their texts above.
  - `figmaMessage(new Error('x'))` → `null`.
  - The image download with `content-length: 25000000` rejects with the too-large text. So does a body that grows past 20 MB with no `content-length` (read the stream with a running byte count).
  - **`token never appears`:** with token `'figd_SECRET_123'`, for each status, neither `String(err)` nor `figmaMessage(err)` contains it.
- [ ] **Step 2: Run** `npx vitest run tests/unit/figma-errors.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `figmaGet` throws `FigmaError`, parsing a seconds-valued `Retry-After`. `fetchFigmaImage` checks `content-length` and counts bytes while reading.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Build-log entry, then commit.**

---

### Task 5: Run IDs, storage, expiry cleanup (~2h)

**Files:**
- Create: `src/lib/runs/id.ts`, `src/lib/runs/store.ts`, `src/lib/runs/save.ts`, `src/lib/runs/cleanup.ts`, `src/app/api/cron/cleanup/route.ts`, `vercel.json`
- Modify: `package.json` (`@vercel/blob`), `.env.example` (`CRON_SECRET=`)
- Test: `tests/unit/run-id.test.ts`, `tests/unit/run-store.test.ts`, `tests/unit/cleanup.test.ts`

**Interfaces:**
- Consumes: `RunQaOutput` (Task 1), `fakeServices` (Task 1).
- Produces:
  ```ts
  // id.ts
  export const RUN_TTL_DAYS = 14;
  export const RUN_ID_RE: RegExp;                          // /^\d{8}-[a-z2-7]{26}$/
  export function newRunId(now: Date, expiresOn?: string): string;  // expiresOn = 'YYYYMMDD'
  export function runExpiry(id: string): string;           // 'YYYYMMDD'
  export function isExpired(id: string, now: Date): boolean;
  export function expiryIso(id: string): string;           // 'YYYY-MM-DDT00:00:00.000Z'
  // store.ts
  export interface RunStore {
    put(pathname: string, body: Buffer | string, contentType: string): Promise<string>;  // returns public URL
    get(pathname: string): Promise<Buffer | null>;
    listRunIds(): Promise<string[]>;      // folder names under runs/
    deleteRun(id: string): Promise<void>; // the 5 known file names under runs/<id>/; no per-run list call
  }
  export class BlobStore implements RunStore {}            // put: access 'public', addRandomSuffix false; get: head() then fetch; listRunIds: list({ prefix: 'runs/', mode: 'folded' }) paged
  export class FileStore implements RunStore { constructor(root: string) }  // URLs: `/api/test-store/${pathname}`
  export function getStore(env?: NodeJS.ProcessEnv): RunStore;  // FileStore(os.tmpdir()/qa-test-store) when fakeServices(), else BlobStore
  // save.ts
  export type PublicMode = 'demo' | 'own' | 'rerun';
  export interface StoredRun {
    result: QaResult;                    // result.slug === id
    mode: PublicMode;
    images: { figma: string; page: string; diff: string };
    sourceRunId: string | null;          // run holding figma.json.gz; null = bundled demo fixture
    ignore: string[];
  }
  export const UPLOADS: Record<PublicMode, number>;       // { demo: 3, own: 5, rerun: 3 }
  export const DEMO_FIGMA_IMAGE = '/examples/mainit-pa-fixture/figma.png';
  export async function saveRun(store: RunStore, a: { id: string; mode: PublicMode; out: RunQaOutput; ignore: string[]; sourceRunId: string | null; figmaImageUrl?: string }): Promise<StoredRun>;
  export async function loadRun(store: RunStore, id: string): Promise<StoredRun | null>;   // null if bad id, expired or missing
  export async function loadFigmaSource(store: RunStore, runId: string): Promise<unknown | null>;
  // cleanup.ts
  export async function cleanupExpired(store: RunStore, now: Date): Promise<{ deleted: string[] }>;
  ```
- Stored files:
  - `own`: `figma.png`, `page.png`, `diff.png`, `figma.json.gz` (gzipped `JSON.stringify(out.figmaRaw)`), then `result.json` **last**. So a half-saved run reads as missing.
  - `demo` and `rerun`: `page.png`, `diff.png`, then `result.json`. `images.figma` = `figmaImageUrl`, which is required for these modes.
  - `result.json` holds the `StoredRun`.
- `vercel.json`: `{ "crons": [{ "path": "/api/cron/cleanup", "schedule": "0 3 * * *" }] }`. The route returns 401 unless `CRON_SECRET` is non-empty and `authorization === 'Bearer ' + CRON_SECRET`.

- [ ] **Step 1: Write the failing tests.**
  - `run-id.test.ts`:
    - `newRunId(new Date('2026-12-10T15:00:00Z'))` matches `/^20261224-[a-z2-7]{26}$/`. Two calls differ.
    - `newRunId(now, '20261220')` starts with `'20261220-'`.
    - `isExpired('20261224-' + 'a'.repeat(26), new Date('2026-12-23T23:59:59Z'))` → `false`; at `2026-12-24T00:00:00Z` → `true`.
    - `RUN_ID_RE` rejects `'../x'`, uppercase and wrong lengths.
    - Every new ID matches `/^[a-z0-9-]{1,40}$/`.
  - `run-store.test.ts` uses a `FileStore` on a temp dir, wrapped to record `put` order:
    - `saveRun` `own` writes exactly `diff.png, figma.json.gz, figma.png, page.png, result.json`; puts = `UPLOADS.own`; the last put ends with `result.json`.
    - `demo` writes 3 files, with `images.figma === DEMO_FIGMA_IMAGE`.
    - `rerun` writes 3 files.
    - `demo` without `figmaImageUrl` throws.
    - `loadRun` → `null` for an expired ID, a malformed ID, a missing run, and a run with page/diff but no `result.json`.
    - `loadFigmaSource` round-trips the Mainit Pa! raw JSON.
  - `run-store.test.ts` also mocks `@vercel/blob`: `BlobStore.put` passes `{ access: 'public', addRandomSuffix: false, contentType }`.
  - `cleanup.test.ts`:
    - Runs expiring yesterday and today are deleted; tomorrow's is kept.
    - Cron route: 401 with no header, a wrong bearer, or `CRON_SECRET` unset; 200 `{ deleted }` with the right bearer (store mocked).
- [ ] **Step 2: Run** `npx vitest run tests/unit/run-id.test.ts tests/unit/run-store.test.ts tests/unit/cleanup.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** to the interfaces. Generate IDs with `crypto.randomBytes(16)` → RFC 4648 base32, lowercase, no padding (26 chars).
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Build-log entry, then commit.**

---

### Task 6: Caps and rate limits (~1.5h)

**Files:**
- Create: `src/lib/limits/budgets.ts`, `src/lib/limits/counter.ts`, `src/lib/limits/caps.ts`
- Modify: `package.json` (`@upstash/redis`), `.env.example` (`QA_IP_SALT=`)
- Test: `tests/unit/caps.test.ts`

**Interfaces:**
- Consumes: `PublicMode`, `UPLOADS` (Task 5); `fakeServices` (Task 1); `CAP_SCALE` from DECISIONS #12.
- Produces:
  ```ts
  // budgets.ts
  export const CAP_SCALE: number;   // from DECISIONS #12
  export const BUDGETS: { demo: { monthly: number; daily: number }; public: { monthly: number; daily: number } };  // floor(spec value × CAP_SCALE)
  export const PER_IP: { demo: { hourly: 3 }; public: { hourly: 3; daily: 6 } };
  // counter.ts
  export interface Counter { incrBy(key: string, by: number, ttlSeconds: number): Promise<number> }  // TTL set when the key is new
  export class MemoryCounter implements Counter {}
  export class UpstashCounter implements Counter {}
  export function getCounter(env?: NodeJS.ProcessEnv): Counter;  // process-wide MemoryCounter under fakes; else Upstash from UPSTASH_* or KV_*; throws 'Rate-limit store is not configured'
  // caps.ts
  export type Budget = 'demo' | 'public';
  export function budgetFor(mode: PublicMode): Budget;
  export type Reservation =
    | { ok: true; refund(): Promise<void> }
    | { ok: false; status: 429 | 503; error: string; paused: boolean };
  export async function reserveRun(counter: Counter, mode: PublicMode, ipHash: string, now: Date): Promise<Reservation>;
  export function hashIp(ip: string, salt: string): string;  // HMAC-SHA256 hex, first 32 chars
  export function clientIp(headers: Headers): string;        // x-real-ip ?? first x-forwarded-for (trimmed) ?? 'unknown'
  ```
- Keys and TTLs:
  - `qa:ip:<budget>:<ipHash>:h:<YYYYMMDDHH>` (3,700 s)
  - `qa:ip:<budget>:<ipHash>:d:<YYYYMMDD>` (90,000 s)
  - `qa:g:<budget>:d:<YYYYMMDD>` (90,000 s)
  - `qa:g:<budget>:m:<YYYYMM>` (2,851,200 s)
- Order:
  1. Per-IP hourly, then (public only) per-IP daily, by +1. Over the limit → refuse. Per-IP counts are never refunded.
  2. Global daily, then global monthly, by +`UPLOADS[mode]`. Over the limit → decrement what was added, then refuse with `paused: true`.
  3. `refund()` decrements both global keys by `UPLOADS[mode]`.
  4. Any counter error → 503, `paused: true`.
- Messages (exact):
  - IP hourly: `You have reached the run limit for now. Try again in an hour.`
  - IP daily: `You have reached today's run limit. Try again tomorrow.`
  - Demo, daily or monthly: `Live runs are paused for today.`
  - Public daily: `The site has reached its free run limit for today. Try again tomorrow.`
  - Public monthly: `The site has reached its free run limit for this month.`
  - Counter error: `Live runs are unavailable right now. Try again later.`

- [ ] **Step 1: Write the failing tests** in `caps.test.ts` with `MemoryCounter` and a fixed `now`. Assertions use `BUDGETS`/`PER_IP`, not literals, so `CAP_SCALE` can't break them.
  - Demo, one IP: 3 OK; the 4th gives the hourly text; one hour later it's OK again.
  - Public, one IP: 6 OK spread over hours; the 7th gives the daily text.
  - Demo global, a new IP each run: OK while `3k ≤ BUDGETS.demo.daily`. The next run gives the paused text, and the global daily key afterwards equals the last accepted total.
  - **`public can't use the demo budget`:** exhaust public daily with own runs, then a demo run is still OK.
  - Monthly key at the limit with a fresh day → the monthly text.
  - `refund()` brings the global keys back down; per-IP keys are unchanged.
  - A counter that throws → `{ ok: false, status: 503, paused: true }`.
  - `BUDGETS.demo.daily >= 6`.
  - `hashIp`: stable, changes with the salt, 32 hex chars, doesn't contain the IP.
  - `clientIp`: prefers `x-real-ip`; otherwise the first `x-forwarded-for` entry; otherwise `'unknown'`.
  - `getCounter({})` throws `'Rate-limit store is not configured'`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/caps.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `UpstashCounter` runs `INCRBY` and `EXPIRE key ttl NX` in one pipeline.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Build-log entry, then commit.**

---

### Task 7: Public run service and the `/api/run` public mode (~2.5h)

**Files:**
- Create: `src/lib/runs/public-run.ts`
- Modify: `src/app/api/run/route.ts`
- Test: `tests/unit/public-run.test.ts`, `tests/unit/run-route.test.ts`

**Interfaces:**
- Consumes: `runQa`, `RunQaOutput`, `UserFacingError` (T1); `Launch`, `launchLocalChromium`, `launchServerlessChromium` (T2); `checkPageUrl`, `startGuardProxy`, `LookupAll` (T3); `figmaMessage`, `FigmaError` (T4); `RunStore`, `newRunId`, `runExpiry`, `RUN_ID_RE`, `saveRun`, `loadRun`, `loadFigmaSource`, `DEMO_FIGMA_IMAGE` (T5); `Counter`, `reserveRun`, `hashIp`, `clientIp` (T6); `explainWithTemplates`, `MAINIT_IGNORE`.
- Produces:
  ```ts
  export type PublicRunInput =
    | { mode: 'demo' }
    | { mode: 'own'; figmaUrl: string; pageUrl: string; token: string; ignore: string[] }
    | { mode: 'rerun'; from: string };
  export interface PublicRunDeps {
    store: RunStore; counter: Counter; now: () => Date; launch: Launch;
    origin: string;        // demo page origin
    ipHash: string;
    lookup?: LookupAll;    // tests
    runQa?: typeof runQa;  // tests
  }
  export type PublicRunOutcome =
    | { ok: true; id: string }
    | { ok: false; status: number; error: string; paused?: boolean; fallback?: string };
  export const DEMO_FIGMA_URL = 'https://www.figma.com/design/EwUt6aOlPH32JWYOH5Xr6Z/Mainit-Pa?node-id=1-198';
  export async function runPublic(input: PublicRunInput, deps: PublicRunDeps): Promise<PublicRunOutcome>;
  ```
- Behaviour:
  - **demo:**
    - reserve the `demo` budget
    - `figma` = the bundled fixture (`fixtures/mainit-pa/figma-nodes.json` + `figma-frame.png`)
    - `pageUrl` = `${origin}/demo/mainit-pa`, `ignore` = `MAINIT_IGNORE`
    - no proxy, no `maxFrame`
    - save with `figmaImageUrl: DEMO_FIGMA_IMAGE`, `sourceRunId: null`
    - when the reservation is refused with `paused`, add `fallback: '/results/mainit-pa-fixture'`
  - **own:**
    - `checkPageUrl` first. On failure → 400 with its reason, and nothing is reserved.
    - Then reserve `public`, start the guard proxy, and run with `figma: { token }`, `capture: { launch, proxyServer }`, `maxFrame: { width: 4000, height: 12000 }`.
    - Save with `sourceRunId: null` (its own `figma.json.gz` holds the source; `loadFigmaSource` reads the run's own ID).
    - Close the proxy in `finally`.
  - **rerun:**
    - `loadRun(from)`. If null → 404 `That result has expired or does not exist.`
    - If the stored mode is `demo` → run as demo.
    - Otherwise `sourceId = stored.sourceRunId ?? stored.result.slug`, and `loadFigmaSource(sourceId)`. If null → 410 `The design data for this result has expired. Run it again with your Figma token.`
    - `checkPageUrl(stored.result.pageUrl)`, reserve `public`, and run with the proxy, `ignore` = `stored.ignore`, `figmaUrl` = `stored.result.figmaUrl`.
    - The ID is `newRunId(now, runExpiry(sourceId))`. Save with `figmaImageUrl: stored.images.figma` and `sourceRunId: sourceId`.
  - **Errors after reserving:** refund, then map.
    - `FigmaError` → `figmaMessage`, with status 429 for 429, 400 for 400/401/403/404, else 502.
    - Any `UserFacingError` (frame limit, not a frame, image too large) → 400 with its message.
    - A Playwright `TimeoutError` → 504 `The page did not finish loading within 30 seconds.`
    - Navigation errors (`net::ERR_*`) → 502 `The page could not be loaded. Check that the URL is public and online.`
    - Anything else → 500 `The run failed. Try again in a few minutes.` Log only `err.name` and the status, never `err.message` for unknown errors.
- **Route, public mode:**
  - Keep the existing origin, content-type and JSON-object checks.
  - `mode` must be `demo`, `own` or `rerun`, else 400 `Unknown run mode`.
  - **own:** `parseFigmaUrl` (400 with its message); `pageUrl` a string; `token` a trimmed string of 1–200 characters, else 400 `A Figma token is required`; `ignore` optional comma-string of ≤ 50 entries, each ≤ 100 characters, else 400 `Ignore list: at most 50 layer names of up to 100 characters`.
  - **rerun:** `from` matches `RUN_ID_RE`, else 400 `Invalid result id`.
  - `QA_IP_SALT` missing (and not fakes) → 503 `Runs are not configured on this deployment`.
  - `origin` = `https://${VERCEL_PROJECT_PRODUCTION_URL}` when set, else `new URL(request.url).origin`.
  - `launch` = `process.env.VERCEL ? launchServerlessChromium : launchLocalChromium`.
  - Respond 200 `{ id }`, or the outcome's status with `{ error, paused?, fallback? }`.
  - `export const maxDuration = 120;`

- [ ] **Step 1: Write the failing tests.**
  - `public-run.test.ts` uses a temp `FileStore`, a `MemoryCounter`, a stub lookup returning `['93.184.216.34']`, and `runQa` mocked through `deps.runQa`, returning a small fixed `RunQaOutput`:
    - **demo:** `runQa` gets `pageUrl` `'https://qa.test/demo/mainit-pa'`, `ignore` `MAINIT_IGNORE`, `capture.proxyServer` undefined, and `explain` that yields `explainedBy: 'template'`. The ID matches `RUN_ID_RE`, and the stored mode is `'demo'`.
    - **own with `http://localhost:3000`:** 400 with the private reason, `runQa` not called, and every counter key still 0.
    - **own OK:** `runQa` gets `figma: { token: 'figd_x' }`, `capture.proxyServer` matching `/^http:\/\/127\.0\.0\.1:\d+$/` and `maxFrame { 4000, 12000 }`. The proxy is closed afterwards: connecting to its port is refused.
    - **rerun of an own run:** `runQa` gets `figma.raw` deep-equal to the saved raw, plus the source's `pageUrl` and `ignore`. The new ID's expiry prefix equals the source's.
    - **rerun of a rerun:** `sourceRunId` stays the original own run's ID.
    - Rerun of a missing ID → 404; with the source's `figma.json.gz` deleted → 410.
    - **demo paused:** outcome has `fallback: '/results/mainit-pa-fixture'`.
    - **`runQa` throws a `FigmaError(429, 396000)`:** status 429, error `…about 5 days.`, and the global keys are refunded to 0.
    - **`runQa` throws a Playwright-style `TimeoutError`:** 504 with the timeout text (the navigation timeout message).
    - **`runQa` throws `new Error('boom')`:** 500 with the generic text, and `'boom'` doesn't appear in any console call.
    - **`token never leaks`:**
      - Use the **real** `runQa`, with global `fetch` stubbed to return 403, then 429, then to throw `TypeError('fetch failed')`.
      - Token: `'figd_LEAKCHECK_123'`. Spy on `console.log/info/warn/error`.
      - For each case, the token is absent from `JSON.stringify(outcome)`, every console argument, and every file under the `FileStore` root (gunzip `.gz` files).
  - `run-route.test.ts` (public block, `QA_RUN_MODE=public`, `QA_IP_SALT=s`, `runPublic` mocked):
    - Unknown mode → 400.
    - **`token is trimmed`:** `' figd_x \n'` reaches `runPublic` as `'figd_x'`.
    - Empty token, or one over 200 characters → 400.
    - Ignore list too long → 400.
    - Bad `from` → 400.
    - No `QA_IP_SALT` → 503.
    - An outcome of `{ ok: false, status: 429, error, paused: true, fallback }` passes through as 429 JSON.
    - `VERCEL_PROJECT_PRODUCTION_URL='qa.example.app'` → `deps.origin === 'https://qa.example.app'`; unset → `'http://localhost:3000'`.
    - Cross-origin is still 403.
    - `maxDuration === 120`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/public-run.test.ts tests/unit/run-route.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** to the behaviour above.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Build-log entry, then commit.**

---

### Task 8: Stored-run viewer, Re-run button, end-to-end public runs (~2h)

**Files:**
- Create: `src/app/r/[id]/page.tsx`, `src/app/r/[id]/page.module.css`, `src/components/RerunButton.tsx`, `src/app/api/test-store/[...path]/route.ts`
- Modify: `src/components/CompareView.tsx` (an `images` prop replaces the hard-coded `src()`), `src/components/ResultsViewer.tsx` (passes `images` through), `src/app/results/[slug]/page.tsx` (passes `exampleImage` URLs), `src/lib/examples.ts` (`exampleImages(slug)`), `playwright.config.ts` (`webServer.env: { QA_RUN_MODE: 'public', QA_FAKE_SERVICES: '1', QA_IP_SALT: 'test' }`), `next.config.ts` (`images.remotePatterns` for `*.public.blob.vercel-storage.com`, only if `next/image` refuses absolute URLs with `unoptimized`)
- Test: `tests/e2e/public-runs.spec.ts`, and the existing `tests/e2e/viewer.spec.ts` unchanged

**Interfaces:**
- Consumes: `getStore`, `loadRun`, `expiryIso`, `StoredRun` (T5); `fakeServices` (T1).
- Produces:
  - `CompareView` / `ResultsViewer` props gain `images: { figma: string; page: string; diff: string }`
  - `exampleImages(slug: string): { figma: string; page: string; diff: string }`
  - `RerunButton({ id }: { id: string })` posts `{ mode: 'rerun', from: id }` and pushes to `/r/<newId>`. It's disabled while busy, and shows the error in a `role="alert"`.
- `/r/[id]`:
  - `dynamic = 'force-dynamic'`, with metadata `robots: { index: false, follow: false }`
  - `notFound()` when `loadRun` returns null
  - The header matches `/results/[slug]`, plus "Deleted on <date from expiryIso>", the notice copy, and `RerunButton`
- The test-store route serves `FileStore` files (correct content type) when `fakeServices()`, else 404. It serves only `runs/<id matching RUN_ID_RE>/<one of the 5 known file names>`, and 404s any other path, including `..` segments.

- [ ] **Step 1: Write the failing e2e tests** in `public-runs.spec.ts`. API calls send a unique `x-real-ip` per test.
  - **`demo run finds 7 bugs with 0 false positives`:**
    - `POST /api/run` `{ mode: 'demo' }` → 200 `{ id }`.
    - `GET /api/test-store/runs/<id>/result.json` → `missingBugs(stored.result.findings)` `[]` and `falsePositives(...)` `[]` (helpers in `tests/helpers/answer-key.ts`).
    - `/r/<id>` is 200, has `meta[name="robots"][content*="noindex"]` and "Deleted on", and all three stage images have `naturalWidth > 0`.
  - **`re-run from a result`:** click "Re-run" → the URL becomes `/r/<other id>`, and the findings list is visible.
  - **`own-page run against localhost is refused`:** `{ mode: 'own', figmaUrl: DEMO_FIGMA_URL, pageUrl: 'http://localhost:3100/demo/mainit-pa', token: 'x' }` → 400 with the private reason.
  - **`unknown, malformed and expired ids are 404`:** `/r/nope` and `/r/20000101-` + 26 `a` characters.
  - **`test store serves only run files`:** `/api/test-store/../package.json` and `/api/test-store/runs/nope/result.json` are 404.
- [ ] **Step 2: Run** `npm run e2e -- public-runs`. Expected: FAIL.
- [ ] **Step 3: Implement.** Stop any reused server on port 3100 first, so the new env applies.
- [ ] **Step 4: Run** `npm run e2e`. Expected: all specs PASS, including viewer, answer-key and practice-key.
- [ ] **Step 5: Build-log entry, then commit.**

---

### Task 9: Entry points — Run it live, the public form, paused fallback (~2h)

**Files:**
- Create: `src/components/RunLiveButton.tsx`, `src/components/PublicRunForm.tsx` (+ `.module.css` each, matching `RunForm.module.css`)
- Modify:
  - `src/app/page.tsx`: when `runMode() === 'public'`, add a section above "Saved comparisons" with `RunLiveButton` ("Watch it find 7 planted bugs") and a link "Check your own page" to `/run`
  - `src/app/run/page.tsx`: public → `PublicRunForm`; local → `RunForm`; off → the disabled notice
  - `src/app/results/[slug]/page.tsx`: `RunLiveButton` on `mainit-pa-fixture` when public
- Test: `tests/e2e/public-ui.spec.ts`

**Interfaces:**
- Consumes: `/api/run` (T7); the "usually N–M seconds" copy from DECISIONS #12.
- Produces:
  - **`RunLiveButton`:**
    - posts `{ mode: 'demo' }`
    - disabled while busy, with the label `Running… <n> s` (elapsed seconds, updated each second) and the hint "usually N–M seconds"
    - on 200, `router.push('/r/' + id)`
    - on `paused`, shows "Live runs are paused for today." and a link "Here's the saved result" to `fallback`
    - other errors go in a `role="alert"`
  - **`PublicRunForm`:**
    - fields: `figmaUrl` (url), `pageUrl` (url, with the hint copy), `token` (`type="password"`, `autoComplete="off"`, with `<details>` "How to make a token" listing: Figma → Settings → Security → Generate new token; scope "File content: read-only"; the shortest expiry), `ignore`
    - shows the notice and token-notice copy
    - posts `{ mode: 'own', … }`, with the same busy behaviour and errors as `RunLiveButton`

- [ ] **Step 1: Write the failing tests** in `public-ui.spec.ts`. Each test calls `page.setExtraHTTPHeaders({ 'x-real-ip': <unique> })`.
  - **`Run it live from home lands on a result`:** click the button; `/r/` appears within 120 s, and the findings list is visible.
  - **`button is disabled while running and shows elapsed time`:** `page.route('**/api/run', …)` delays 1.5 s, then fulfils `{ id: '20991231-' + 'a'.repeat(26) }`. The button is disabled and its text matches `/Running… \d+ s/`.
  - **`paused demo shows the saved result link`:** a mocked 429 `{ error: 'Live runs are paused for today.', paused: true, fallback: '/results/mainit-pa-fixture' }` shows that text and a link "Here's the saved result" with that `href`.
  - **`run form shows the token how-to and notices`:** the token input has `type="password"` and `autocomplete="off"`; the notice, token-notice and page-URL hint copy are visible; "How to make a token" expands.
  - **`form shows the server error`:** a mocked 400 `{ error: 'Page URL must be publicly reachable (it points to a private or local address)' }` is shown in `role="alert"`.
- [ ] **Step 2: Run** `npm run e2e -- public-ui`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run lint && npm test && npm run e2e`. Expected: all PASS.
- [ ] **Step 5: Build-log entry, then commit.**

---

### Task 10: Launch — accounts, preview checks, docs, merge (~2h + waits)

Run in the main session, because it needs the user.

**Files:**
- Modify:
  - `README.md`: hosted runs, `QA_RUN_MODE`, env vars, limits, Limitations (public pages only; system fonts other than the bundled stand-ins can wrap differently; results public-by-link for 14 days)
  - `.env.example`: all vars from Global Constraints
  - `DECISIONS.md`: entries for the calls made during build
  - `docs/case-study.md`: architecture diagram, decisions, results, interview questions updated for public runs
  - `docs/build-log.md`

- [ ] **Step 1: Hand-off to the user** (written steps):
  1. Vercel → Storage → Create → Blob, and connect it to this project (all environments).
  2. Marketplace → Upstash → Redis, free plan, connected to the project.
  3. Settings → Environment Variables for Production and Preview:
     - `QA_RUN_MODE=public`
     - `QA_IP_SALT` = 32 random bytes in hex (`openssl rand -hex 32`, run by the user)
     - `CRON_SECRET` = another such value
  4. Keep the Fluid compute setting from DECISIONS #12.
- [ ] **Step 2: Push `feat/public-runs`.** Vercel builds a protected preview. The user runs the spec's manual checks on it and reports each result:
  1. Run it live from home: 7 bugs, 0 false positives on the result page.
  2. Own page: the pricing-card Figma frame against `https://qa-your-figma-design.vercel.app/demo/pricing-card`, with the scoped short-expiry token typed into the form. Expect 4 findings matching `fixtures/pricing-card/expected.json`.
  3. Re-run that result: a new result, with no token asked for.
  4. `http://10.0.0.1/` and `http://169.254.169.254/` are refused with the private message.
  5. A 4th demo run within an hour shows the per-IP message.
  6. Vercel Usage after these runs: Blob advanced operations and Active CPU line up with 3/5 uploads per run and DECISIONS #12's CPU figure.
- [ ] **Step 3: Docs.** Update the README, `.env.example`, DECISIONS, and the case study (from `docs/build-log.md`, per `CLAUDE.md`). Run `npm run lint && npm test && npm run e2e`. Expected: all PASS.
- [ ] **Step 4: Build-log entry, then commit.**
- [ ] **Step 5: Use superpowers:finishing-a-development-branch.** Merging to `main` deploys production, so ask the user first.
- [ ] **Step 6: Day-15 follow-up** (note it in DECISIONS with the date): in the Blob browser, the first runs' folders are gone and the cron log shows `deleted` IDs.
