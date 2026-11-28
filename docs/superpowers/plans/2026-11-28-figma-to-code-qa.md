# Figma-to-Code QA Tool Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a tool that compares a Figma frame against a live page by exact values. It produces a result (three images plus findings in plain English) and shows saved results on a read-only hosted demo that finds all 7 planted Mainit Pa! bugs.

**Architecture:** One pipeline function, `runQa`, does the work: normalise the Figma node tree → capture the page DOM and screenshot with Playwright → pair elements → compare with rules and knock-on suppression → pixel diff → explain with Claude (template fallback) → write `public/examples/<slug>/`. A Next.js App Router app shows the saved results and hosts the clean demo page. Runs are local-only (CLI, plus an API route guarded by an env var).

**Tech Stack:** Next.js (App Router) + React + TypeScript, Playwright (capture + e2e), Vitest (unit), pngjs + pixelmatch, `@anthropic-ai/sdk`, tsx (scripts), Vercel.

**Spec:** `docs/superpowers/specs/2026-11-28-figma-to-code-qa-design.md`

## Global Constraints

- Every task ends with the `CLAUDE.md` learning-log routine: append an entry to `docs/build-log.md` (Task, What was built, Key decisions, Concepts to know, Interview check, Files changed), print a 3–5 line summary in the terminal, then commit the code and the log entry together. If subagents implement, the main session writes the entry after reviewing their work.
- Secrets: `FIGMA_TOKEN` and `ANTHROPIC_API_KEY` live only in `.env.local` (created by the owner, gitignored). Never print, log or write them into fixtures or results.
- Playwright never runs on the host. Hosted pages only read static files.
- Claude explains measured findings only. Any returned ID that isn't in the measured list is dropped.
- Findings are worded neutrally: "design: X, page: Y".
- Demo frame: file `EwUt6aOlPH32JWYOH5Xr6Z`, node `1:198` (`Desktop / 1440`, 1440×2570).
- Ignore list for the demo (pixel diff only): layer names `Hero Illustration`, `Art/*`, `Banig Divider`, `Sun Mark`.
- Tolerances: colour exact RGB; font size, weight and family exact; line height and letter spacing ±0.5; gap and padding ±0.5px; position ±1px; size ±1px (fixed-size layers only); radius exact.
- Answer-key pass bar (owner's Done condition): all 7 `expected.json` bugs found as **top-level** findings (matching figma node id + category), and **0** top-level false positives. A false positive is a top-level finding whose `figmaNodeId` is neither a bug node nor an `unlisted` node (`1:611`). Extra findings on a bug node are part of that bug.
- Budget is 12–20h. Hours per task are given as a guide.

## Review Focus

1. **Figma URL variants** (`node-id=1-198`, `node-id=1%3A198`, branch URLs, no `node-id`): parse correctly, or give a clear error naming the missing piece. Tested in Task 1.
2. **Page taller or shorter than the frame:** crop or pad to the frame size so the diff never crashes and all three images share one size. Tested in Task 7.
3. **Web fonts not loaded at capture time:** would cause false typography findings on every text. Capture waits for `document.fonts.ready`. Tested in Task 4.
4. **Repeated text** ("Start my suki plan" ×2, "Mainit Pa!" ×2, "Add" ×4): each copy pairs with its nearest box, not the first match. Tested in Task 5.
5. **Claude failure modes** (no key, network error, malformed JSON, unknown IDs): fall back to template explanations, never crash, never add findings. Tested in Task 8.

---

## File Structure

```
src/lib/types.ts                 shared types (Task 1)
src/lib/figma/url.ts             parseFigmaUrl (Task 1)
src/lib/figma/client.ts          REST calls (Task 2)
src/lib/figma/normalize.ts       node tree → DesignElement[] + tokens (Task 2)
src/lib/page/capture.ts          Playwright capture (Task 4)
src/lib/page/collect.ts          in-browser DOM collector, serialisable fn (Task 4)
src/lib/compare/pair.ts          pairing (Task 5)
src/lib/compare/color.ts         hex/rgba, contrast, nearest token (Task 6)
src/lib/compare/rules.ts         per-category checks (Task 6)
src/lib/compare/suppress.ts      knock-on suppression (Task 6)
src/lib/diff.ts                  fit + pixelmatch (Task 7)
src/lib/pipeline.ts              runQa (Task 7)
src/lib/explain/claude.ts        Claude call + validation (Task 8)
src/lib/explain/templates.ts     fallback wording (Task 8)
scripts/record-figma.ts          records fixtures (Task 2)
scripts/export-art.ts            exports ignored art as SVG for demo page (Task 3)
scripts/qa.ts                    CLI (Task 7)
src/app/demo/mainit-pa/…         clean demo page (Task 3)
src/app/page.tsx                 example list (Task 9)
src/app/results/[slug]/…         viewer (Task 9)
src/app/run/page.tsx, src/app/api/run/route.ts   local run form (Task 10)
tests/unit/*.test.ts             Vitest
tests/e2e/*.spec.ts              Playwright Test (webServer on :3100)
fixtures/mainit-pa/              BUGS.md, expected.json, figma-frame.png, figma-nodes.json, page-elements.json
public/examples/<slug>/          result.json, figma.png, page.png, diff.png
```

---

### Task 1: Scaffold, shared types, Figma URL parsing (~1h)

**Files:**
- Create: Next.js app at repo root (`create-next-app`, TypeScript, App Router, `src/`, ESLint, no Tailwind), `vitest.config.ts`, `playwright.config.ts`, `.gitignore` (must include `.env.local`, `.env*.local`, `/test-results`, `/playwright-report`), `.env.example` (`FIGMA_TOKEN=`, `ANTHROPIC_API_KEY=`, `QA_ALLOW_RUNS=`), `src/lib/types.ts`, `src/lib/figma/url.ts`
- Test: `tests/unit/url.test.ts`

**Interfaces:**
- Produces, in `src/lib/types.ts`:
```ts
export type Box = { x: number; y: number; w: number; h: number };       // relative to frame/page top-left
export type RGBA = { r: number; g: number; b: number; a: number };      // r,g,b 0–255 ints, a 0–1
export type Font = { family: string; size: number; weight: number; lineHeight: number; letterSpacing: number };
export type Category = 'color' | 'typography' | 'spacing' | 'position' | 'size' | 'radius' | 'text';
export interface Token { name: string; kind: 'color' | 'text'; color?: RGBA; font?: Font }
export interface DesignElement {
  id: string; name: string; path: string; type: string; parentId: string | null; childIds: string[];
  box: Box; ignored: boolean;
  text?: string; font?: Font; color?: RGBA; truncated?: boolean;
  fill?: RGBA; stroke?: RGBA; radius?: number;
  fixedWidth: boolean; fixedHeight: boolean;
  layout?: { direction: 'row' | 'column'; spaceBetween: boolean; padding: [number, number, number, number] };
}
export interface PageElement {
  id: string; selector: string; tag: string; parentId: string | null; childIds: string[];
  box: Box; text?: string; font: Font; color: RGBA; background: RGBA; border?: RGBA; radius: number; truncated: boolean;
}
export type Pairs = Map<string, string>;                                   // designId → pageId
export interface Finding {
  id: string; category: Category; figmaNodeId: string; layerPath: string; selector: string;
  property: string; design: string | number; page: string | number;
  designBox: Box; pageBox: Box; token?: string; note?: string; related: Finding[];
  explanation?: { title: string; explanation: string; likelyCause: string };
}
export interface QaResult {
  slug: string; figmaUrl: string; pageUrl: string; createdAt: string;
  frame: { width: number; height: number }; findings: Finding[];
  unpaired: { design: number; page: number }; summary: string; explainedBy: 'claude' | 'template';
}
```
- Produces: `parseFigmaUrl(url: string): { fileKey: string; nodeId: string }` (throws `Error` with a message naming what's missing)

- [ ] **Step 1: Scaffold.** create-next-app refuses non-empty directories, so scaffold in a temp dir and move the files into the repo root. Keep the existing `CLAUDE.md`, `PLAN.md`, `DECISIONS.md`, `docs/`, `fixtures/` and `.env.example`, and merge into the existing `.gitignore` (it already has `.env*.local`, `node_modules`). Also add `.superpowers/`. Add vitest, @playwright/test, tsx and dotenv. Run `npx playwright install chromium`. Add scripts: `test` (vitest run), `e2e` (playwright test), `qa` (tsx scripts/qa.ts). Playwright config: `testDir: tests/e2e`, webServer `npm run build && npm run start -- -p 3100`, `baseURL http://localhost:3100`, `reuseExistingServer: true`.
- [ ] **Step 2: Write the failing tests** in `tests/unit/url.test.ts`:
  - `parses node-id with dash`: `…/design/EwUt6aOlPH32JWYOH5Xr6Z/Untitled?node-id=1-198&t=x` gives `{fileKey:'EwUt6aOlPH32JWYOH5Xr6Z', nodeId:'1:198'}`
  - `parses url-encoded colon`: `node-id=1%3A198` gives `nodeId '1:198'`
  - `uses branch key`: `/design/AAA/branch/BBB/Name?node-id=2-3` gives `fileKey 'BBB'`
  - `throws on missing node-id`: error message matches `/node-id/`
  - `throws on non-figma url`: error message matches `/figma\.com/`
- [ ] **Step 3: Run** `npm test -- url` and expect FAIL (module not found).
- [ ] **Step 4: Implement** `parseFigmaUrl` in `src/lib/figma/url.ts` using `new URL()`. Accept both `/design/` and `/file/` paths.
- [ ] **Step 5: Run** `npm test -- url` and expect 5 passed. Also `npm run build` succeeds.
- [ ] **Step 6: Check `.env.local` exists** (it does, created by the owner). Never read, print or commit it. Add `QA_ALLOW_RUNS=` to `.env.example`.
- [ ] **Step 7: Log and commit** following `CLAUDE.md` (`feat: scaffold app, shared types, figma url parsing`).

### Task 2: Figma client, recorded fixture, normalisation (~2h)

**Files:**
- Create: `src/lib/figma/client.ts`, `src/lib/figma/normalize.ts`, `scripts/record-figma.ts`, `fixtures/mainit-pa/figma-nodes.json`
- Test: `tests/unit/normalize.test.ts`

**Interfaces:**
- Consumes: `parseFigmaUrl`, types from Task 1
- Produces:
  - `fetchFigmaNodes(fileKey: string, nodeId: string, token: string): Promise<unknown>` (raw `GET https://api.figma.com/v1/files/:key/nodes?ids=:id`, header `X-Figma-Token`)
  - `fetchFigmaImage(fileKey, nodeId, token, format: 'png' | 'svg' = 'png'): Promise<Buffer>` (`GET /v1/images/:key?ids=:id&format=…&scale=1`, then downloads the returned URL)
  - `normalizeFigma(raw: unknown, nodeId: string, ignore: string[]): { frame: { width: number; height: number }; elements: DesignElement[]; tokens: Token[] }`
  - `export const MAINIT_IGNORE = ['Hero Illustration', 'Art/*', 'Banig Divider', 'Sun Mark']` (glob `*` suffix only)

- [ ] **Step 1: Write** `scripts/record-figma.ts` (loads `.env.local` with dotenv, args `--url --out-dir`). It writes `figma-nodes.json` (the raw response, pretty-printed) and leaves the existing `figma-frame.png` alone unless `--png` is passed. Run it for the demo URL. Check: `grep -c "$FIGMA_TOKEN"`-style leak check through a node one-liner that reads the token from the env and asserts the file doesn't contain it. It prints only `ok`/`LEAK`.
- [ ] **Step 2: Write the failing tests** against `fixtures/mainit-pa/figma-nodes.json`:
  - `frame size`: `{width:1440,height:2570}`
  - `bug1 fill`: element `1:218` `fill` equals `{r:0x5B,g:0x2A,b:0x87,a:1}`
  - `bug3 font`: element `I1:408;1:192` font `size 21, weight 700`, text `'Ube Cheese Pandesal'`
  - `bug4 radius`: `1:534` radius `12`; `1:345` (instance) radius `20`
  - `bug5 box`: `1:612` box relative to its parent `1:611` is `x 34, y 35`; `1:611.layout` is `undefined`
  - `bug6 color`: `1:624` color `#D2B48C`
  - `bug7 truncation`: `1:206` `truncated true`, `fixedWidth true`, box `w 84`
  - `cards row`: `1:344.layout.direction 'row'`, `spaceBetween false`
  - `hidden excluded`: no element with id `1:536` or `1:564`
  - `ignored flagged`: `1:226` and all its descendants have `ignored true`. `1:215` has `ignored false`
  - `tokens`: contains `{name:'Ube/700', kind:'color'}` with color `#5A2A86`, and `Heading/H3` with font size 22, weight 600
- [ ] **Step 3: Run** `npm test -- normalize` and expect FAIL.
- [ ] **Step 4: Implement** `normalizeFigma`. Do a depth-first walk from `nodes[nodeId].document`. Box = `absoluteBoundingBox` minus the frame's. Skip `visible === false` subtrees. `path` joins names with ` › `. Colours: first visible `SOLID` paint, channels `Math.round(c*255)`, `a = color.a * (paint.opacity ?? 1)`. Text uses `style.fontSize / fontWeight / lineHeightPx / letterSpacing / fontFamily`, `truncated = style.textTruncation === 'ENDING'`, and `fixedWidth = style.textAutoResize` not `'WIDTH_AND_HEIGHT'`. Frames use `layoutSizingHorizontal/Vertical === 'FIXED'` (with no auto layout, fixed counts as true), `layoutMode` → direction, `primaryAxisAlignItems === 'SPACE_BETWEEN'` → spaceBetween, and the padding fields. Tokens: for every node with `styles.fill` or `styles.text`, look up `raw.nodes[id].styles[styleId].name` and record that node's value once per name.
- [ ] **Step 5: Run** `npm test -- normalize` and expect all to pass.
- [ ] **Step 6: Log and commit** (`feat: figma client, recorded fixture, normalisation`).

### Task 3: Clean Mainit Pa! demo page (~2.5h)

**Files:**
- Create: `scripts/export-art.ts`, `public/demo/mainit-pa/*.svg`, `src/app/demo/mainit-pa/page.tsx`, `src/app/demo/mainit-pa/page.module.css`, `src/app/demo/mainit-pa/fonts.ts`
- Test: `tests/e2e/demo-page.spec.ts`

**Interfaces:**
- Consumes: `fetchFigmaImage` (Task 2), the normalised elements for exact values
- Produces: route `/demo/mainit-pa` (1440 wide, ≈2570 tall)

- [ ] **Step 1: Export art.** `scripts/export-art.ts` exports each ignored subtree as SVG through `fetchFigmaImage(…,'svg')`: `Sun Mark 1:201`, `Hero Illustration 1:226`, `Banig Divider 1:266`, and the visible `Art/*` frame inside each card. Find the instance IDs in `figma-nodes.json`. Card 3 is `1:573`.
- [ ] **Step 2: Write the failing e2e test** at viewport 1440×2570:
  - `primary buttons use Ube/700`: computed `background-color` of both "Start my suki plan" elements is `rgb(90, 42, 134)`
  - `card gap is 24`: the second card's left edge minus the first card's right edge is `24 ± 0.5`
  - `card titles are 22px / 600`: all three titles
  - `cards radius 20`: all three
  - `step badges at 32,32` relative to their card, in all three steps, and the three step cards have equal widths (±0.5)
  - `legal text is Ink/600`: `rgb(107, 90, 75)`
  - `nav link not truncated`: "Delivery areas" has `scrollWidth <= clientWidth`
  - `fonts loaded`: `document.fonts.status === 'loaded'`, and among the loaded `FontFace`s (`[...document.fonts].filter(f => f.status === 'loaded')`) there's a family containing `Fraunces` and one containing `Bricolage`. Don't use `document.fonts.check('… Fraunces')`, because `next/font` renames families.
- [ ] **Step 3: Run** `npm run e2e -- demo-page` and expect FAIL (404).
- [ ] **Step 4: Build the page** from the Figma values (the `get_design_context` output and the normalised fixture), applying BUGS.md's **Expected** column for the 7 bug sites and making step 3 identical to steps 1–2. Load the fonts with `next/font/google` (`Fraunces` with axes `SOFT`, `WONK`; `Bricolage_Grotesque` with `opsz`, `wdth`), and put colour and text tokens as CSS custom properties. Use semantic HTML (nav, header, section, article, footer).
- [ ] **Step 5: Run** `npm run e2e -- demo-page` and expect PASS. Then compare it visually against `fixtures/mainit-pa/figma-frame.png` by eye, at the same size.
- [ ] **Step 6: Log and commit** (`feat: clean Mainit Pa demo page`).

### Task 4: Page capture (~1.5h)

**Files:**
- Create: `src/lib/page/capture.ts`, `src/lib/page/collect.ts`, `fixtures/mainit-pa/page-elements.json`
- Test: `tests/e2e/capture.spec.ts`

**Interfaces:**
- Consumes: `PageElement`, `Box`, `RGBA`, `Font`
- Produces: `capturePage(url: string, viewport: { width: number; height: number }): Promise<{ screenshot: Buffer; elements: PageElement[] }>` and `collectElements()` (self-contained, runs through `page.evaluate`)

- [ ] **Step 1: Write the failing e2e test** (capture `http://localhost:3100/demo/mainit-pa` at 1440×2570):
  - `fonts ready`: the element with text `'Fresh out of the pugon.'` has a `font.family` that includes `Fraunces` and `font.size 44`
  - `direct text only`: the element whose text is `'Delivery areas'` has no child element with the same text
  - `colors parsed`: the legal element `color` deep-equals `{r:107,g:90,b:75,a:1}`
  - `screenshot size`: PNG width 1440
  - `invisible skipped`: no element with `box.w === 0 || box.h === 0`
  - writes `fixtures/mainit-pa/page-elements.json` (for the Task 5 unit tests)
- [ ] **Step 2: Run** `npm run e2e -- capture` and expect FAIL.
- [ ] **Step 3: Implement.** `capturePage` launches Chromium (deviceScaleFactor 1), goes to the URL with `waitUntil: 'networkidle'`, awaits `document.fonts.ready`, takes a full-page screenshot and runs `collectElements`. `collectElements` walks `document.body`, skipping `display:none`, `visibility:hidden` and zero-size elements. `id` is the walk index as a string. `selector` is a `nth-of-type` path. `text` is the trimmed concatenation of direct text nodes, or undefined. `truncated = scrollWidth > clientWidth && textOverflow === 'ellipsis'`. `font.family` is the first family in the computed list, with quotes stripped and normalised. `next/font` renames families to forms like `__Fraunces_a1b2c3`, so strip the leading underscores, the trailing `_<hash>` and any `Fallback`, and turn underscores into spaces. The `fonts ready` test must assert the family equals `'Fraunces'` exactly. `lineHeight` uses `parseFloat`, falling back to `size*1.2` for `normal`.
- [ ] **Step 4: Run** `npm run e2e -- capture` and expect PASS. Commit `page-elements.json`.
- [ ] **Step 5: Log and commit** (`feat: playwright page capture`).

### Task 5: Pairing (~2h)

**Files:**
- Create: `src/lib/compare/pair.ts`
- Test: `tests/unit/pair.test.ts` (uses `figma-nodes.json` through `normalizeFigma` plus `page-elements.json`)

**Interfaces:**
- Consumes: `DesignElement[]`, `PageElement[]`
- Produces: `pairElements(design: DesignElement[], page: PageElement[]): { pairs: Pairs; unpaired: { design: number; page: number } }`

- [ ] **Step 1: Write the failing tests:**
  - `pairs text exactly`: `1:342` → the page element with text `'Fresh out of the pugon.'`
  - `repeated text pairs to nearest`: `I1:218;1:130` (hero button text) and `I1:620;1:130` (CTA band) pair to *different* page elements, each with box y within 20px of its design box
  - `four "Add" buttons pair distinctly`: the nav "Order na" is separate, and the three card "Add" texts map to 3 distinct page IDs
  - `pairs containers via children`: `1:344` (Cards) pairs to a page element whose box is within 2px of `x 80, w 1280`
  - `button container may share the text element`: `1:218` pairs to the same page element as its text, or to that element's parent, whichever box is closer to 204×52
  - `bug sites all paired`: `1:218, 1:344, I1:408;1:192, 1:534, 1:612, 1:611, 1:624, 1:206` all present in `pairs`
  - `ignored never paired`: no `ignored` design ID is in `pairs`
- [ ] **Step 2: Run** `npm test -- pair` and expect FAIL.
- [ ] **Step 3: Implement.**
  1. Text: normalise (collapse whitespace, lower case, strip a trailing `…`). For each design text, the candidates are page elements whose text equals it, or starts with it if the design text is truncated. Choose by the smallest `boxDistance`, defined as the sum of absolute differences of x, y, w, h. Each page element pairs at most once: process the design texts in order of their best distance (greedy).
  2. Containers, bottom-up: take the lowest common ancestor of the page elements paired with the container's children. Consider that ancestor and up to 3 of its own ancestors, plus the paired element itself when the container has one child. Pick the one with the smallest `boxDistance` to the container's box.
- [ ] **Step 4: Run** `npm test -- pair` and expect PASS.
- [ ] **Step 5: Log and commit** (`feat: design-to-page element pairing`).

### Task 6: Comparison rules, contrast, tokens, suppression (~2.5h)

**Files:**
- Create: `src/lib/compare/color.ts`, `src/lib/compare/rules.ts`, `src/lib/compare/suppress.ts`
- Test: `tests/unit/color.test.ts`, `tests/unit/rules.test.ts`

**Interfaces:**
- Consumes: `DesignElement`, `PageElement`, `Pairs`, `Token`
- Produces:
  - `toHex(c: RGBA): string` (`#RRGGBB` upper case), `contrastRatio(fg: RGBA, bg: RGBA): number`, `nearestToken(c: RGBA, tokens: Token[]): { name: string; exact: boolean } | undefined`
  - `compareElements(design: DesignElement[], page: PageElement[], pairs: Pairs, tokens: Token[]): Finding[]` (raw findings, flat, `related: []`)
  - `suppressKnockOn(findings: Finding[], design: DesignElement[]): Finding[]` (top-level only, with descendants moved into `related`)

- [ ] **Step 1: Write the failing colour tests:** `toHex({r:91,g:42,b:135,a:1}) === '#5B2A87'`; `contrastRatio(#D2B48C, #FBF4E6)` ≈ 1.8 (±0.1); `contrastRatio(#6B5A4B, #FBF4E6)` ≈ 6.0 (±0.2); `nearestToken(#5B2A87, tokens)` → `{name:'Ube/700', exact:false}`.
- [ ] **Step 2: Write the failing rule tests** using the real fixtures (normalised Figma + `page-elements.json` + `pairElements`), then `suppressKnockOn`:
  - `finds all 7`: for each bug in `expected.json`, a top-level finding with that `figmaNodeId` and a category in its map — `{1:'color',2:'spacing',3:'typography',4:'radius',5:'position',6:'color',7:'text'}`
  - `bug values`: #1 design `'#5B2A87'` page `'#5A2A86'` token `'Ube/700'`; #2 design `23` page `24`; #3 has two typography findings, `fontSize 21→22` and `fontWeight 700→600`; #4 `12→20`; #5 `'34,35'→'32,32'`; #6 note matches `/1\.8:1/` and `/6\.0:1/`; #7 design `'truncated'` page `'full'`
  - `no false positives`: zero top-level findings whose `figmaNodeId` isn't a bug node or `1:611`
  - `step 3 width reported`: a `size` finding on `1:611` (368 vs ≈410.7), and the findings on its text children `1:614`/`1:615`, if any, sit in its `related`
  - `no position findings in space-between rows`: no `position` finding on `1:203` (nav Links)
- [ ] **Step 3: Run** `npm test -- color rules` and expect FAIL.
- [ ] **Step 4: Implement the rules** (tolerances from Global Constraints) for each paired design element that isn't ignored:
  - **color:** text → `color` vs page `color`; non-text with a fill → `fill` vs page `background`; stroke vs `border`. Skip if the design alpha is 0. For text, add a `note` with both contrast ratios against the nearest ancestor background on each side.
  - **typography:** size, weight, family, lineHeight, letterSpacing; one finding per property.
  - **spacing:** for auto-layout parents with `!spaceBetween` and ≥ 2 paired children, gap = measured distance between consecutive children's boxes on the main axis. Report once per parent, using the first gap that differs. Padding = the first child's offset from the parent box, only when `!spaceBetween`.
  - **position:** only for children of design frames with no `layout`. Offset = child box minus parent box. Report `'x,y'` strings.
  - **size:** only when `fixedWidth`/`fixedHeight`.
  - **radius:** exact.
  - **text:** `truncated` differs, or the normalised text differs.
  - Finding `id` = `${figmaNodeId}:${category}:${property}`.
- [ ] **Step 5: Implement `suppressKnockOn`.** For each `size` finding, if any ancestor design element has a finding, move it into the `related` of the nearest such ancestor finding. Other categories stay top-level, because position is measured relative to the parent and isn't a knock-on of the parent's size. Bug #5 (`1:612` position, inside `1:611` which has a size finding) must stay top-level. Add a test: `bug5 stays top-level`.
- [ ] **Step 6: Run** `npm test` and expect everything to pass. If there are any false positives, either fix the demo page (if it's a real fidelity gap) or fix the rule. Never loosen a tolerance below what the bugs need.
- [ ] **Step 7: Log and commit** (`feat: comparison rules, contrast, knock-on suppression`).

### Task 7: Pixel diff, pipeline, CLI, answer-key test (~2h)

**Files:**
- Create: `src/lib/diff.ts`, `src/lib/pipeline.ts`, `scripts/qa.ts`
- Test: `tests/unit/diff.test.ts`, `tests/e2e/answer-key.spec.ts`

**Interfaces:**
- Consumes: everything above.
- Also creates `src/lib/explain/templates.ts` with `explainWithTemplates(findings: Finding[]): { findings: Finding[]; summary: string; explainedBy: 'template' }` (one short title and explanation per category, containing both values), used as `runQa`'s default `explain`. Task 8 adds the Claude path and makes `explainFindings` the default.
- Produces:
  - `fitToSize(png: Buffer, width: number, height: number): Buffer` (crops, or pads with white)
  - `pixelDiff(a: Buffer, b: Buffer): { diff: Buffer; mismatchedPixels: number }` (pixelmatch, threshold 0.1)
  - `type FigmaSource = { raw: unknown; image: Buffer }`
  - `runQa(opts: { slug: string; figmaUrl: string; pageUrl: string; figma?: FigmaSource; ignore?: string[]; outDir?: string; explain?: (f: Finding[], t: Token[]) => Promise<{ findings: Finding[]; summary: string; explainedBy: 'claude' | 'template' }> }): Promise<QaResult>`. When `figma` is missing it fetches using `FIGMA_TOKEN`. It writes `result.json`, `figma.png`, `page.png` and `diff.png` to `outDir ?? public/examples/<slug>`.
  - CLI: `npm run qa -- --figma <url> --page <url> --slug <slug> [--ignore "A,B"] [--fixture <dir>]`

- [ ] **Step 1: Write the failing diff tests:** a 10×20 PNG fitted to 10×10 → 10×10; a 10×5 PNG fitted to 10×10 → 10×10 with white bottom rows; identical images → `mismatchedPixels 0`.
- [ ] **Step 2: Write the failing answer-key e2e test.** Run `runQa` with `figma` loaded from `fixtures/mainit-pa/` (no network), `pageUrl http://localhost:3100/demo/mainit-pa`, `ignore MAINIT_IGNORE`, `outDir` a temp dir, and `explain` the template fallback. Assert: the 7 bugs are found (same matching as Task 6), 0 false positives, all four output files exist, and all three PNGs are 1440×2570.
- [ ] **Step 3: Run** `npm test -- diff` and `npm run e2e -- answer-key`, and expect FAIL.
- [ ] **Step 4: Implement** `diff.ts`, `runQa` (`parseFigmaUrl` → normalise → capture → fit → pair → compare → suppress → diff → explain → write) and the CLI. `--fixture` loads the `figma-nodes.json` and `figma-frame.png` files.
- [ ] **Step 5: Run** both again and expect PASS.
- [ ] **Step 6: Log and commit** (`feat: qa pipeline, pixel diff, CLI, answer-key test`).

### Task 8: Explanations: Claude plus template fallback (~1.5h)

**Files:**
- Create: `src/lib/explain/claude.ts`
- Modify: `src/lib/explain/templates.ts` (from Task 7), `src/lib/pipeline.ts` (default explain → `explainFindings`)
- Test: `tests/unit/explain.test.ts`

**Interfaces:**
- Consumes: `Finding`, `Token`
- Produces: `explainWithTemplates(findings: Finding[]): { findings; summary; explainedBy: 'template' }` and `explainFindings(findings: Finding[], tokens: Token[], client?: AnthropicLike): Promise<{ findings: Finding[]; summary: string; explainedBy: 'claude' | 'template' }>`. Make it `runQa`'s default `explain`.

- [ ] **Step 1: Load the `claude-api` skill.** Use it to pick the model (set by a `CLAUDE_MODEL` env var with a default) and the structured-output mechanism. The response shape is `{ summary: string; items: { id: string; title: string; explanation: string; likelyCause: string }[] }`.
- [ ] **Step 2: Write the failing tests** (mock client):
  - `templates cover every category`: each of the 7 categories produces a non-empty title and explanation containing the design and page values
  - `drops unknown ids`: a mock returning items for `['real-id', 'made-up']` → the output has exactly the input findings, and none has `made-up` content
  - `no key → template`: with `ANTHROPIC_API_KEY` unset, `explainedBy === 'template'` and no client call is made
  - `client throws → template`: `explainedBy === 'template'`
  - `malformed response → template`
  - `missing item → that finding keeps its template text`
  - `prompt has no images and lists every finding id`: inspect the mock's received request
- [ ] **Step 3: Run** `npm test -- explain` and expect FAIL.
- [ ] **Step 4: Implement.** The prompt gives the role (a design QA reviewer writing for a front-end developer), the neutral-wording rule, the "likely cause may name Figma hygiene (detached style or component) when a token is one step off" guidance, and the findings and tokens as JSON.
- [ ] **Step 5: Run** `npm test` and expect all to pass.
- [ ] **Step 6: Log and commit** (`feat: claude explanations with validated template fallback`).

### Task 9: Results viewer (~2.5h)

**Files:**
- Create: `src/app/page.tsx`, `src/app/results/[slug]/page.tsx`, `src/components/CompareView.tsx`, `src/components/FindingsList.tsx`, `src/lib/examples.ts`, plus a committed `public/examples/mainit-pa-fixture/` made by `npm run qa -- … --fixture fixtures/mainit-pa --slug mainit-pa-fixture` with template text, so the viewer works before the real run
- Test: `tests/e2e/viewer.spec.ts`

**Interfaces:**
- Consumes: `QaResult` JSON under `public/examples/*/result.json`
- Produces: `listExamples(): QaResult[]` and `getExample(slug): QaResult | null` (read with fs at build time; the routes use `generateStaticParams`)

- [ ] **Step 1: Write the failing e2e tests:**
  - `home lists examples`: `/` shows a link to `/results/mainit-pa-fixture` with a finding count
  - `slider reveals`: on the results page, setting the range input to 0 and then 100 changes the clip width of the top image from 0% to 100%
  - `modes switch`: the Slider/Overlay/Diff buttons show `figma+page`, `figma+page with opacity`, and `diff.png` respectively
  - `findings grouped`: headings for each category present, 7+ items
  - `click highlights`: clicking a finding shows an outline box positioned at that finding's `designBox` (scaled), and scrolls it into view
  - `related collapsed`: the step-3 size finding shows a "related" toggle
  - `unknown slug 404s`
- [ ] **Step 2: Run** `npm run e2e -- viewer` and expect FAIL.
- [ ] **Step 3: Implement.** Use CSS Modules. Both images are rendered at the same scaled width inside one relative container. The slider is an `<input type=range>` controlling `clip-path: inset(0 X% 0 0)` on the top image. Outlines are absolutely positioned and scaled by `containerWidth / frame.width`. The design must work at 375px wide (images on top, list below) and be keyboard-accessible (buttons, range, focus outlines).
- [ ] **Step 4: Run** `npm run e2e` (all) and expect PASS.
- [ ] **Step 5: Log and commit** (`feat: results viewer with slider, overlay, diff and findings`).

### Task 10: Local run form (~1h)

**Files:**
- Create: `src/app/run/page.tsx`, `src/app/api/run/route.ts`
- Test: `tests/unit/run-route.test.ts`

**Interfaces:**
- Consumes: `runQa`, `parseFigmaUrl`
- Produces: `POST /api/run` `{ figmaUrl, pageUrl, slug }` → `200 QaResult`, or `403` unless `QA_ALLOW_RUNS === 'true'`, or `400` on a bad URL or a slug that isn't `^[a-z0-9-]{1,40}$`. The `/run` page is hidden from navigation when runs aren't allowed.

- [ ] **Step 1: Write the failing tests** (call the route handler directly, with `runQa` mocked): `403 when QA_ALLOW_RUNS unset`; `400 on bad figma url` (message from `parseFigmaUrl`); `400 on slug '../x'`; `200 passes args to runQa`.
- [ ] **Step 2: Run** `npm test -- run-route` and expect FAIL.
- [ ] **Step 3: Implement** the route (`runtime = 'nodejs'`) and a simple form that redirects to `/results/<slug>` on success. Note: results written at runtime show up in dev; production needs a rebuild.
- [ ] **Step 4: Run** `npm test` and expect PASS.
- [ ] **Step 5: Log and commit** (`feat: local-only run form and API route`).

### Task 11: Real run, deploy, README, case study (~1.5h)

**Files:**
- Create: `public/examples/mainit-pa/*`, `README.md`, `docs/case-study.md`
- Modify: `docs/build-log.md`

- [ ] **Step 1: Real run.** With `.env.local` in place, run `npm run qa -- --figma "<demo url>" --page http://localhost:3000/demo/mainit-pa --slug mainit-pa --ignore "Hero Illustration,Art/*,Banig Divider,Sun Mark"`. Check `explainedBy: 'claude'`, all 7 bugs listed, and the explanations read sensibly. Check that `result.json` contains no secrets.
- [ ] **Step 2 (optional, for the case study):** the owner fixes bug #2 in Figma (gap → 24). Re-run as `--slug mainit-pa-after-fix` and confirm the spacing finding is gone.
- [ ] **Step 3: README.** Cover what it is, a screenshot, how to run it locally (`.env.example`, `npm run qa`, `QA_ALLOW_RUNS`), how the tests prove the 7-of-7 result, and the limitations.
- [ ] **Step 4: Deploy** to Vercel with no secrets set; the owner links the project. Check that `/`, `/results/mainit-pa` and `/demo/mainit-pa` load, and that `/run` is hidden and `/api/run` returns 403.
- [ ] **Step 5: Write `docs/case-study.md`** from `docs/build-log.md`, following the "When the project is finished" section of `CLAUDE.md`. Include the Mermaid architecture diagram and the 10 interview questions.
- [ ] **Step 6: Log and commit** (`docs: real example, readme, case study`).
