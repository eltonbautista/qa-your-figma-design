# Build log

One entry per completed plan task. See `CLAUDE.md` for the entry format.

## Task 1 — Scaffold, shared types, Figma URL parsing

**What was built:** A Next.js 16 + TypeScript app (App Router, no Tailwind) with Vitest for unit tests and Playwright Test for browser tests. All the data shapes the tool passes around (design elements, page elements, findings, results) now live in one types file. A small function turns any Figma frame link into the file key and node ID the API needs.

**Key decisions:**
- **Types first.** The shared types were defined before any logic, so every later task codes against the same contract instead of inventing its own field names. The alternative, letting types emerge task by task, tends to drift once several agents work on separate pieces.
- **Built-in URL parser.** The link parser uses the browser-standard `URL` class rather than a regex. It decodes `%3A` for free, and the domain check (`figma.com` or a subdomain) is easy to get right. A regex would have been shorter but more fragile.
- **Two test runners.** Vitest handles fast logic tests and Playwright Test handles browser tests. Each does one job well.

**Concepts to know:**
- *Figma node ID:* every layer has an ID like `1:198`. In URLs the colon becomes a dash (`node-id=1-198`), so the parser converts it back.
- *Branch URLs:* a Figma branch has its own key, `/design/<file>/branch/<branchKey>/…`, and the API needs the branch key, not the main file's.
- *Test-driven development (TDD):* write the test, watch it fail for the expected reason, then write just enough code to pass. The failing run proves the test can catch the bug.

**Interview check:**
- *Why write the types before any code?* — They're the contract between pipeline stages: normalise → capture → pair → compare. Fixing them early means the stages can be built and tested separately, even by different people or agents.
- *How do you stop someone passing a lookalike domain?* — Check `hostname === 'figma.com' || hostname.endsWith('.figma.com')` on the parsed URL. A substring check would accept `evilfigma.com`.

**Files changed:** `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.ts`, `playwright.config.ts`, `.gitignore`, `.env.example`, `src/app/*` (scaffold), `src/lib/types.ts`, `src/lib/figma/url.ts`, `tests/unit/url.test.ts`, `AGENTS.md`, `docs/build-log.md`

## Task 2 — Figma client, recorded fixture, normalisation

**What was built:** A small Figma REST client fetches the frame's node tree and its rendered image. A one-off script saved the real Mainit Pa! node tree as a test fixture, reading the token from `.env.local` and never printing it. The normaliser turns Figma's deeply nested JSON into a flat list of elements, each with its position relative to the frame, colours, fonts, radius, sizing and auto-layout settings. It also gathers the file's colour and text styles as named "tokens".

**Key decisions:**
- **Record the API response once and test against the file**, instead of calling Figma in every test run or hand-writing fake data. The tests run offline with no token, and they check the real data: all 7 planted bug values were read back exactly.
- **Flatten the tree into a list with parent and child IDs.** Later steps (pairing and comparison) need to look elements up by ID and walk to parents, which a flat list makes simple.
- **Skip hidden layers and their children entirely, and mark illustration layers as ignored rather than dropping them.** Hidden art variants would otherwise create phantom mismatches. Illustrations stay in the list so the pixel diff can still cover them.
- **Build tokens from what's actually used.** Each style name is linked to the value of a layer that uses it. That's how the tool later knows `#5A2A86` is `Ube/700` even though bug #1's button isn't linked to it.

**Concepts to know:**
- *absoluteBoundingBox:* Figma's on-canvas position of a layer. Subtracting the frame's box gives coordinates that line up with a page screenshot taken at the same size.
- *Auto layout vs fixed/hug/fill sizing:* auto layout is Figma's flexbox. `FIXED` layers have a set size, `HUG` shrinks to fit the content, and `FILL` stretches. Only fixed sizes are worth comparing, because hug and fill depend on rendering.
- *Paint opacity × colour alpha:* a Figma fill's visible alpha is the colour's own alpha times the paint's opacity.
- *Fixture recording:* save a real external response once, commit it, and test against it. The tests become fast, deterministic and runnable without credentials.

**Interview check:**
- *Why not mock the Figma API with hand-written JSON?* — Hand-written mocks encode your assumptions about the API. A recorded response encodes the API's actual shape, including quirks like compound instance IDs (`I1:408;1:192`).
- *How did you keep the token out of the repo?* — It lives only in a gitignored `.env.local`, loaded by dotenv inside the script. Nothing prints it, and a leak check confirmed the saved fixture doesn't contain it.

**Files changed:** `src/lib/figma/client.ts`, `src/lib/figma/normalize.ts`, `scripts/record-figma.ts`, `fixtures/mainit-pa/figma-nodes.json`, `tests/unit/normalize.test.ts`, `docs/build-log.md`

## Task 3 — Clean Mainit Pa! demo page

**What was built:** A real web page at `/demo/mainit-pa` that rebuilds the Figma landing page the way it *should* have been designed. The 7 planted bugs are corrected (purple button on the Ube/700 token, 24px card gap, matching card titles, radius 20 on every card, aligned step badges, readable footer text, untruncated nav link), and everything else matches Figma exactly. The illustrations are exported from Figma as SVGs, and the fonts load through `next/font`. This page is the "live page" the QA tool compares against.

**Key decisions:**
- **Build the reference page myself instead of finding a site.** With a page I control, every difference the tool reports is either a planted bug or a fidelity gap I can explain. That's what makes "7 of 7, 0 false positives" meaningful.
- **Fix bugs through shared markup, not one-off overrides.** All three cards and all three steps use the same component and class, so the clean page has no hidden asymmetries of its own.
- **Design values as CSS custom properties** named after the Figma styles (`--ube-700`, `--ink-600`), so the CSS reads like the design system.
- **Added the `opsz` font axis.** Without it, Fraunces rendered slightly wider than in Figma, the headline wrapped to 4 lines and everything below shifted 72px.

**Concepts to know:**
- *Knock-on differences:* fixing one bug moves other things. Equal-width steps make steps 1–2 narrower than in Figma (410.7 vs 432px), and a full-width nav link shifts its centred neighbours by about 11px. The comparison rules must not report those as separate defects: auto-layout children aren't position-checked, and stretch-to-fill widths aren't size-checked.
- *Variable font axes:* fonts like Fraunces have adjustable axes (weight, optical size `opsz`, `SOFT`, `WONK`). Different axis settings change glyph widths, and with them line wrapping.
- *next/font:* Next.js downloads Google Fonts at build time and self-hosts them, renaming the family (e.g. `__Fraunces_abc123`). The tool must normalise that name.

**Interview check:**
- *Why not test against a real production site?* — I wouldn't know the right answers. A controlled page with known, planted differences turns the demo into a measurable test: recall (did it find all 7?) and precision (did it flag anything else?).
- *What did you learn from building the reference page?* — Fixing one defect shifts other measurements. That directly shaped the comparison rules: measure positions relative to the parent, and only compare sizes that the design fixes.

**Files changed:** `src/app/demo/mainit-pa/page.tsx`, `page.module.css`, `fonts.ts`, `scripts/export-art.ts`, `public/demo/mainit-pa/*.svg`, `tests/e2e/demo-page.spec.ts`, `docs/build-log.md`

## Task 4 — Page capture

**What was built:** A `capturePage(url, viewport)` function opens the page in headless Chromium at the Figma frame's size and waits for the network and web fonts to settle. It then takes a full-page screenshot and collects every visible element: position, direct text, colours, border, corner radius and font settings. It also normalises the renamed `next/font` families back to their real names. For the demo it produced 90 elements, saved as a fixture for the pairing tests.

**Key decisions:**
- **Read computed styles in the browser, not CSS source.** `getComputedStyle` gives what the browser actually rendered, whatever the stylesheet or framework. That's the value to compare against Figma.
- **Wait for `document.fonts.ready`.** Measuring before web fonts load would report fallback fonts and wrong text sizes as mismatches on every text.
- **Direct text only.** An element's text is its own text nodes, not its children's. Otherwise a `<section>` would "contain" every heading inside it and pair with the wrong layer.
- **Fixed after review:** when the CLI runs this code through `tsx`, the bundler wraps named functions in a `__name()` helper that doesn't exist in the browser, so `page.evaluate` would crash. A one-line shim injected with the code fixes it, and a unit test reproduces the failure.

**Concepts to know:**
- *page.evaluate:* Playwright serialises a function to text and runs it inside the page. That's why the function must be self-contained, and why bundler-added helpers can break it.
- *Computed vs declared style:* the computed value is the final resolved value after the cascade, inheritance and units (e.g. `rgb(90, 42, 134)`, `22px`). Declared values can be `var(--x)` or `1.375rem`.
- *Document-relative boxes:* `getBoundingClientRect()` is relative to the viewport. Adding the scroll offset gives coordinates that line up with a full-page screenshot.

**Interview check:**
- *Why did the capture work in tests but not from the CLI?* — Different transpilers. Playwright's test runner uses Babel, while the CLI uses tsx/esbuild with `keepNames`, which injects `__name()` calls. The serialised function referenced a helper that only exists in Node. A shim plus a VM-based regression test fixed it.
- *How do you avoid flaky measurements?* — Fixed viewport and device scale factor, wait for network idle *and* fonts, and read computed styles rather than guessing from CSS.

**Files changed:** `src/lib/page/capture.ts`, `src/lib/page/collect.ts`, `tests/e2e/capture.spec.ts`, `tests/unit/collect.test.ts`, `tests/unit/capture-source.test.ts`, `fixtures/mainit-pa/page-elements.json`, `docs/build-log.md`

## Task 5 — Pairing design layers with page elements

**What was built:** `pairElements` decides which page element renders each Figma layer. That's the step that makes value-by-value comparison possible. Text layers pair first, by matching text. Repeated labels ("Add" ×3, "Start my suki plan" ×2) go to the closest box, and a truncated design label ("Delivery a…") still matches its full page text. Containers (cards, rows, buttons) then pair bottom-up through the page elements their children landed on. On the demo, every non-ignored text layer and all 8 bug sites pair correctly.

**Key decisions:**
- **Anchor on text, then build upward.** Text is the most reliable shared signal between a design and a page. Class names and DOM structure differ from Figma's layer tree, but the words are the same. Containers are then found as the lowest common ancestor of their children's page elements, picking the candidate whose box is closest to the design box.
- **Global greedy by distance** instead of first-match. All (design, page) candidate pairs are sorted by box distance and the closest is taken first, so a repeated label can't steal a nearer match. An optimal assignment (the Hungarian algorithm) would be more rigorous, but greedy is simpler and enough here.
- **A container may share its only child's element.** On the page, a button's label *is* the button element, while Figma has a button frame with a text layer inside. Allowing the share keeps both the fill and the text comparable.
- **Unpaired elements are counted, not reported.** A dot, a 1px divider and the art wrappers have no text to anchor on. Skipping them avoids guesses that would become false positives.

**Concepts to know:**
- *Lowest common ancestor (LCA):* the deepest DOM element containing all the given elements. It's the natural page counterpart for a design group whose children were already found.
- *Box distance:* the sum of the absolute differences of x, y, width and height. It's a cheap, explainable similarity score for "which of these candidates is the same thing?"
- *Greedy vs optimal assignment:* greedy takes the best remaining pair each time and can be beaten in contrived cases. The Hungarian algorithm guarantees the minimum total cost at O(n³).

**Interview check:**
- *What's the hardest part of comparing a design to a page?* — Knowing which element is which. Layer trees and DOM trees don't line up, so I pair on text first and derive containers from their children, using geometry only as a tie-breaker.
- *How do you handle the same label appearing several times?* — Every candidate gets a box distance, and pairs are assigned globally from the smallest distance up. Each copy lands on its nearest element, and each page element is used once.

**Files changed:** `src/lib/compare/pair.ts`, `tests/unit/pair.test.ts`, `docs/build-log.md`

## Task 6 — Comparison rules, contrast, tokens, knock-on suppression

**What was built:** For every paired element, the tool now checks colour, typography, spacing (gap and padding), position, size, corner radius and text. Each difference becomes a neutral finding, "design: X, page: Y". Colour findings name the nearest design token (e.g. `#5B2A87` is one step off `Ube/700`), and text colour findings include WCAG contrast on both sides ("1.8:1 in design, 6.0:1 on page"). A suppression pass folds knock-on size differences under the finding that caused them. On the real fixtures the result is **all 7 planted bugs as top-level findings and 0 false positives** (10 top-level findings in total: the 7 bugs, an extra width finding on bug #7's node, and the unlisted step-3 width).

**Key decisions:**
- **Measure geometry, not CSS.** Gap and padding are computed from the children's boxes on both sides, so they compare correctly whether the page uses flex `gap`, margins or grid.
- **Each check only where it's meaningful.** Size is compared only for layers Figma marks fixed. Position only for children of frames without auto layout. Gap only for packed (not space-between) rows. Each rule exists to stop one specific false positive, such as text that sizes itself, or nav links that a centred row moves around.
- **Exact colour and font matching.** Bug #1 differs by 1 per RGB channel, so any colour tolerance would miss it. Tolerances only loosen where rendering really varies: ±0.5 on line height and letter spacing, ±1px on position and size.
- **Fold only size findings.** Folding every category under a parent finding would have hidden bug #5 (a misaligned badge) under the step-3 width finding.
- **A "hand-sized FILL" heuristic.** Figma shares space equally between "fill" siblings, so a fill child with a different width was overridden by hand and is treated as fixed. That's how the step-3 width is caught. The reviewer noted it doesn't yet account for min/max widths or wrapping rows.

**Concepts to know:**
- *Precision vs recall:* recall is "did we find all the real bugs?" (7/7) and precision is "is everything we report real?" (0 false positives). Tightening one usually costs the other. Here, each rule's scope is what lets both hold.
- *WCAG contrast ratio:* linearise sRGB, compute relative luminance `0.2126R + 0.7152G + 0.0722B`, then `(L_light + 0.05) / (L_dark + 0.05)`. AA needs 4.5:1 for body text.
- *Knock-on suppression:* one root cause (step 3 narrower) produces several symptoms (its text boxes narrower). Grouping them under the root keeps the report readable and the false-positive count honest.

**Interview check:**
- *How did you get zero false positives without overfitting to the demo?* — No rule names a Mainit layer or node ID (the reviewer grepped for it). Every rule is scoped by layout semantics (fixed vs hug vs fill, auto layout vs absolute, packed vs space-between), and each exists because it prevents a whole class of false positives, not one instance.
- *Why doesn't the tool say which side is wrong?* — It can't know. Sometimes the design is wrong (all 7 bugs here) and sometimes the code is. It reports neutrally and uses tokens as a hint: "the page matches Ube/700, the design is one shade off".

**Files changed:** `src/lib/compare/color.ts`, `src/lib/compare/rules.ts`, `src/lib/compare/suppress.ts`, `src/lib/figma/normalize.ts`, `tests/unit/color.test.ts`, `tests/unit/rules.test.ts`, `tests/unit/normalize.test.ts`, `DECISIONS.md`, `docs/build-log.md`

## Task 7 — Pixel diff, pipeline, CLI, answer-key test

**What was built:** One function, `runQa`, now runs the whole tool. It parses the Figma link, normalises the design, captures the page, pairs, compares, suppresses knock-ons, makes a pixel-diff heatmap, writes plain-language explanations (templates for now) and saves `result.json` plus three same-size PNGs. A CLI (`npm run qa`) wraps it, and `--fixture` runs it on recorded Figma data with no token. The answer-key browser test runs the real pipeline against the served demo page and prints **"answer key: found 7/7, FP 0"**, which is the project's Done condition, checked end to end.

**Key decisions:**
- **One pipeline function, injectable parts.** Figma data and the explainer can be passed in, so tests use recorded data and templates (offline, deterministic, free), while real runs fetch live data and call Claude. That's dependency injection without a framework.
- **Fit the page screenshot to the frame size** by cropping, or padding with white, before diffing. Pixel diff needs identical dimensions, and a page is rarely exactly the frame's height.
- **One shared answer-key helper** used by both the unit test and the end-to-end test, so "found" and "false positive" mean the same thing everywhere.
- **Validate the slug before any file I/O** (`^[a-z0-9-]{1,40}$`), so a name can't escape the output folder.

**Concepts to know:**
- *pixelmatch:* compares two same-size RGBA buffers pixel by pixel, with an anti-aliasing-aware threshold, and paints differences into a third image (the heatmap). Good for "where" something differs, not "what".
- *Pixel diff vs structured diff:* the pixel diff covers everything visually, including illustrations, but can't say "gap is 23 vs 24". The structured comparison can. The tool uses both.
- *End-to-end acceptance test:* a test that runs the real system against a known scenario and checks the business outcome (7 found, 0 false), not internal details.

**Interview check:**
- *How do you know it works and isn't just passing its own tests?* — The acceptance test runs the whole pipeline against a real rendered page in Chromium, using real recorded Figma data, and checks it against an answer key written before the tool existed. A reviewer also checked that the matcher needs both node ID and category, and that only top-level findings count.
- *Why both a pixel diff and value comparison?* — Pixels show where something looks different, including art the rules skip. Values explain what differs, with exact numbers. Together they give a heatmap for the eye and a precise list for the developer.

**Files changed:** `src/lib/diff.ts`, `src/lib/pipeline.ts`, `src/lib/explain/templates.ts`, `scripts/qa.ts`, `tests/unit/diff.test.ts`, `tests/e2e/answer-key.spec.ts`, `tests/helpers/answer-key.ts`, `tests/unit/rules.test.ts`, `package.json`, `package-lock.json`, `docs/build-log.md`

## Task 8 — Claude explanations with a validated template fallback

**What was built:** When `ANTHROPIC_API_KEY` is set, the tool sends Claude the measured findings and the design tokens as JSON, with no images. Claude returns a title, a plain-English explanation and a likely cause for each finding ID, plus an overall summary. The response must match a JSON schema. Any ID Claude returns that wasn't measured is dropped, and Claude can only fill in explanation text, never the measured values. If there's no key, the call fails or the response is malformed, the run falls back to template wording and still succeeds.

**Key decisions:**
- **Claude explains; code measures.** Claude never sees the screenshots and can't add findings. It rewrites only `explanation` fields keyed by IDs the code produced. That rules out hallucinated defects, which was the design's main anti-goal.
- **Structured output via JSON schema** (`output_config.format`) rather than parsing free text. It's then validated by hand, because the schema shapes the response but code still checks it.
- **Templates first, Claude on top.** The template version is built first and Claude's items overwrite it per finding, so a partial response degrades one finding at a time, not the whole report.
- **Fail fast and quietly.** 30s timeout, no retries, and a one-line warning that logs only the error class, never messages that might echo headers.
- **Model:** default `claude-opus-5-5` with `effort: 'low'`, following the claude-api skill. It can be overridden with `CLAUDE_MODEL`.

**Concepts to know:**
- *Grounding / constrained generation:* give the model only verified facts and restrict what it can write back. The output can be wrong in wording but not in substance.
- *Structured outputs:* a JSON schema in the request makes the model return parseable data. You still validate, because types, empty strings and unknown IDs are application rules.
- *Prompt injection:* layer names and text from a Figma file end up in the prompt. Because the response can only change explanation strings, a malicious file can at worst produce misleading wording, not fake findings.
- *Dependency injection for tests:* a narrow `AnthropicLike` interface lets unit tests pass a mock client, so tests are offline and free.

**Interview check:**
- *How do you stop the LLM from hallucinating defects?* — It never decides what's wrong. The code measures and assigns IDs, and Claude only writes text for those IDs. Unknown IDs are dropped and measured fields can't be overwritten.
- *What happens if the API is down?* — Every failure path (no key, timeout, error, malformed JSON, missing items) falls back to template text. The QA run still produces a complete result marked `explainedBy: 'template'`.

**Files changed:** `src/lib/explain/claude.ts`, `src/lib/pipeline.ts`, `tests/unit/explain.test.ts`, `package.json`, `package-lock.json`, `docs/build-log.md`

## Task 9 — Results viewer

**What was built:** The public face of the tool. The home page lists the saved examples with their finding counts. Each result page shows the design and the page screenshot in one compare area with three modes: **Slider** (drag to reveal design over page), **Overlay** (adjustable opacity) and **Diff** (the pixelmatch heatmap). Beside it, the findings list is grouped by category with colour swatches, design → page values and token hints. Clicking a finding outlines its box on the images, and knock-on findings fold into a "related" toggle. A committed example (`mainit-pa-fixture`), generated from recorded data with template text, means the site works with no keys.

**Key decisions:**
- **Fully static.** Pages read `result.json` at build time with `generateStaticParams`, so the hosted demo needs no server code, Playwright or secrets. Unknown slugs return a real 404.
- **Outlines positioned in percentages** of the frame size (`x / frame.width * 100%`) inside a container with the frame's aspect ratio. Outlines stay aligned at any screen width without measuring the DOM in JavaScript.
- **Slider via `clip-path: inset()`** on the top image, driven by a labelled range input. It's accessible, cheap to animate and has no canvas.
- **Turned off `cacheComponents`/`partialPrefetching`** (the Next 16 starter defaults). With them on, an unknown slug returned 200 instead of 404, and `dynamicParams = false` isn't allowed.
- **A quiet "inspection instrument" look:** one UI typeface (IBM Plex Sans), a neutral palette with category colours as a consistent key, dark mode via `prefers-color-scheme`, visible focus rings and reduced-motion respected.

**Concepts to know:**
- *Static generation (SSG):* HTML is built once at deploy time from files, served from a CDN, cheap and fast, with nothing to attack at runtime.
- *`clip-path: inset(0 X% 0 0)`:* hides the right X% of an element. Moving X with a slider creates a before/after reveal.
- *Accessible custom controls:* real `<button>`s with `aria-pressed`, a `<label>` tied to the range input and `:focus-visible` styles. Keyboard and screen-reader users get the same tool.

**Interview check:**
- *Why not let visitors run their own comparisons?* — That needs a Playwright-capable server, shared API keys and abuse protection. For a portfolio, saved results show the same capability at no cost or risk, and anyone can run the full tool locally from the repo.
- *How do the outlines stay aligned on mobile?* — Boxes are stored in frame pixels and rendered as percentages of a container with the frame's aspect ratio, so they scale with the image.

**Note:** the capture browser test rewrites `fixtures/mainit-pa/page-elements.json` on each run. This run only changed the `body` element's font and colour, and the answer-key result was unaffected.

**Files changed:** `src/app/page.tsx`, `src/app/page.module.css`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/results/[slug]/*`, `src/components/{ResultsViewer,CompareView,FindingsList}.tsx` (+ CSS modules), `src/lib/examples.ts`, `next.config.ts`, `public/examples/mainit-pa-fixture/*`, starter SVGs removed, `fixtures/mainit-pa/page-elements.json`, `tests/e2e/viewer.spec.ts`, `docs/build-log.md`

## Task 10 — Local-only run form

**What was built:** A `/run` page with a form (Figma URL, page URL, slug, optional ignore list) and a `POST /api/run` route that calls the same `runQa` pipeline as the CLI, then redirects to the new result. It only works when `QA_ALLOW_RUNS=true`. Otherwise the route returns 403, the page shows "Runs are disabled on this deployment", and the home page hides the link. The hosted demo stays read-only.

**Key decisions:**
- **One pipeline, two front doors.** The CLI and the API route both call `runQa`, so there's no second implementation to drift.
- **Guard first.** The flag check is the very first line of the handler, before the request body is read or any URL parsed. On the hosted site nothing reaches Playwright.
- **Validate at the edge.** The slug regex (blocks path traversal into `public/examples/`), the Figma URL (reusing `parseFigmaUrl`'s messages) and http(s)-only page URLs are all checked before running.
- **Dynamic import of the pipeline** inside the handler, so the static build never pulls Playwright into the page bundles.

**Concepts to know:**
- *Feature flag via environment variable:* the same code ships everywhere, and the environment decides what's enabled. Here that means local runs on, hosted runs off.
- *Prerendered vs per-request:* `/run` is prerendered, so it reads the flag at build time. The API route reads it on every request, and that per-request check is the real security boundary.
- *SSRF (server-side request forgery):* a server that fetches user-supplied URLs can be pointed at internal addresses. Accepted risk here because the route only runs on the owner's machine, opt-in.

**Interview check:**
- *How do you make sure the public site can't be used to run Playwright?* — The route refuses unless `QA_ALLOW_RUNS=true`, checked first on every request. The hosted deployment never sets it, and the pipeline is only imported inside the handler after the check.
- *Why have both a CLI and a form?* — The CLI is scriptable and testable. The form is friendlier for demos. Both are thin wrappers around one function.

**Files changed:** `src/app/run/page.tsx` (+ form component and styles), `src/app/api/run/route.ts`, `src/app/page.tsx`, `tests/unit/run-route.test.ts`, `docs/build-log.md`

## Task 11 — Real run, README, final review fixes, case study

**What was built:** A README covering what the tool is, how it works, the answer key, running it locally, tests, deploying and limitations, with a screenshot of the viewer. A final whole-branch review on the most capable model then led to one fix wave:
- a fixed-height root frame no longer swallows other findings;
- non-rgb colours (`oklch`, `lab`, `color()`) are normalised through a 1×1 canvas;
- the answer-key test can no longer pass on an empty key;
- the capture test no longer rewrites the committed fixture;
- `/api/run` rejects cross-site and malformed requests;
- `explainedBy` reports honestly;
- the README was corrected.

The case study (`docs/case-study.md`) was written from this log.

**Key decisions:**
- **No fake "live" example.** The fresh live run was blocked: Figma's API returned HTTP 429 with a ~4.6-day retry-after on the Starter plan, after the earlier recording and export calls. Rather than copying the fixture result under the live name, the README says the live re-run is pending. The Done condition still rests on real data, because the fixture *is* a live API response recorded earlier the same day.
- **One fix wave, then one re-review**, instead of fixing findings one by one. That's cheaper and keeps the reviewed scope clear.
- **No deploy.** Publishing to Vercel is public and needs the owner's account, so the app is deploy-ready and the steps are documented.

**Concepts to know:**
- *API rate limits:* a 429 with `Retry-After` means "stop until then". Recorded fixtures are exactly what keep development and tests going when an API says no.
- *CSRF on local tools:* a browser page can POST `text/plain` to `localhost` without a CORS preflight. Requiring `application/json` and checking `Origin` blocks it.
- *Colour spaces in CSS:* modern CSS colours (`oklch`) are computed and reported as-is by Chrome, so any tool that reads computed colours must convert them to sRGB before comparing.

**Interview check:**
- *What did the final review catch that per-task reviews missed?* — Cross-cutting cases. A fixed-height root frame would become a fold host for every size finding, which only shows up when you think about the whole pipeline on a different design. Also modern colour formats that the demo never used.
- *What would you do differently?* — Budget API calls. I'd export art and record fixtures in one pass, and cache responses locally, to avoid exhausting a low rate-limit tier.

**Files changed:** `README.md`, `docs/images/viewer.png`, `src/lib/compare/{rules,suppress}.ts`, `src/lib/page/collect.ts`, `src/app/api/run/route.ts`, `src/lib/explain/claude.ts`, `tests/e2e/{answer-key,capture,collect-colors}.spec.ts`, `tests/helpers/answer-key.ts`, `tests/unit/{rules,run-route,explain}.test.ts`, `docs/case-study.md`, `docs/build-log.md`

## Task 12 — Plain-language template explanations (follow-up)

**What was built:** The template explanations, used whenever there's no Claude API key, now have one sentence per measured property instead of one line per category. They name the layer, round the numbers, say which way and how far each value moved, say which side matches a design token exactly, flag contrast below WCAG AA, and count the size differences folded under a finding. The saved `mainit-pa-fixture` example was regenerated with the new wording. Its 10 findings are unchanged.

**Key decisions:**
- **Templates instead of an API key.** The owner didn't want to pay for API calls. Better templates cost nothing, give the same text on every run and are easy to test. Hand-editing `result.json` would have helped one example only. Claude stays an optional upgrade.
- **Hints, not verdicts.** The wording stays neutral ("design: 23px, page: 24px"). It only leans one way when there's evidence: a value that matches a token exactly, or one value on the 4px spacing scale while the other isn't.
- **Generic fallback kept.** An unknown property or a non-numeric value still gets the old category sentence, so a new rule never ends up with no explanation.
- **The code came before its tests** this time. The tests were written right after, against exact expected sentences.

**Concepts to know:**
- *Graceful degradation:* the feature still works when an optional dependency (here, the LLM) is missing. The AI only improves the wording. The findings never depend on it.
- *WCAG AA contrast:* normal-size text needs a contrast ratio of at least 4.5:1 against its background. Large text needs 3:1.
- *Design tokens:* named values (such as `Ube/700`) shared by design and code. A value that's one unit away from a token usually means someone typed it by hand instead of using the token.

**Interview check:**
- *Why not just use the LLM for explanations?* — Cost and determinism. The code already knows the layer, both values, the token and the contrast, so a template can say it clearly for free. An LLM adds nicer phrasing and guesses at causes, which is why it's optional.
- *How do you keep templates from claiming too much?* — They only state measured facts. The one hint they give (the 4px scale) is worded as "more likely", and only appears when exactly one of the two values fits the scale.

**Files changed:** `src/lib/explain/templates.ts`, `src/lib/explain/claude.ts`, `tests/unit/explain.test.ts`, `tests/e2e/answer-key.spec.ts`, `public/examples/mainit-pa-fixture/result.json`, `DECISIONS.md`, `docs/build-log.md`

## Task 13 — Practice example: pricing card (follow-up)

**What was built:** A second, smaller example for rehearsing the tool. The Figma frame **Practice / Pricing card** (node `5:65`) sits next to the Mainit Pa! frame and uses the file's existing styles. It was built through the Figma MCP. Unlike Mainit Pa!, the design is correct here and four mistakes are planted in the page at `/demo/pricing-card`: a hard-coded button colour, a 12px gap instead of 16px, bold instead of semibold on the price, and an 8px radius instead of 12px. A new answer-key test checks 4/4 found with 0 false positives. `docs/practice.md` walks through the run step by step.

**Key decisions:**
- **Bugs in the page, not in Figma.** That's the common real case: the design is the spec and the code drifted. It also exercises the tool in the opposite direction from Mainit Pa!.
- **Clean first, then plant.** The page was built to match the frame and the tool reported 0 differences before any bug was added. So every later finding comes from a planted bug, not from a mismatched build.
- **Fixture exported through the plugin API.** The REST API was still rate-limited (429, about 4 days left). The MCP can't use the `JSON_REST_V1` export, so a small script serialised exactly the fields the normaliser reads into the REST `/nodes` shape. Style IDs use the style keys. The README and the fixture say how to re-record it with the real API.
- **A real bug found along the way.** The root frame paired with `<body>` instead of the page wrapper, which caused a false "background colour" finding. Fix: `<body>` and `<html>` are only used as a last resort (DECISIONS.md #11).

**Concepts to know:**
- *Why `<body>` matched:* the tool sets the browser viewport to the frame's size, and `body` is styled to fill the viewport. So its box matches the root frame by construction, whatever the design says. A closer box isn't always the better pair when one side was sized to fit.
- *Second datasets catch overfitting:* the Mainit Pa! page happened to be exactly as tall as its frame, so this case never came up. A small second example with different proportions found it straight away.

**Interview check:**
- *How do you know your tool isn't tuned to one demo?* — I added a second design with a different shape and with the bugs on the opposite side. It found one real pairing bug, which I fixed with a general rule and a unit test. Both answer keys now pass.
- *What if the design changes?* — Re-record the fixture (`scripts/record-figma.ts`) and rerun the answer-key tests. The tests read the recorded data, so they're offline and repeatable.

**Files changed:** `src/app/demo/pricing-card/{page.tsx,page.module.css}`, `src/lib/compare/pair.ts`, `fixtures/pricing-card/{BUGS.md,expected.json,figma-nodes.json,figma-frame.png}`, `tests/e2e/practice-key.spec.ts`, `tests/unit/pair.test.ts`, `docs/practice.md`, `README.md`, `DECISIONS.md`, `docs/build-log.md`

## Public launch 1 — Guard proxy: opening a stranger's link safely

**What was built:** The hosted tool opens web addresses that strangers type in. A small proxy now sits between the browser and the internet and refuses anything that isn't an ordinary public website. A separate first check gives a clear message for bad links.

**Key decisions:**
- **A proxy, not only a check on the typed link.** A public page can redirect to an internal address, or load an image from one. The proxy sees every connection.
- **Look up the name once, connect to that exact address.** Otherwise a hostname can resolve to a safe address for the check and an internal one for the connection (DNS rebinding).
- **IPv6: allow only the public range**, rather than listing bad ranges, because a block list is easy to leave incomplete.
- **Download cap (80 MB)** so one page can't use up the free bandwidth.

**Concepts to know:**
- *SSRF (server-side request forgery):* tricking a server into fetching something only it can reach, such as the cloud metadata address 169.254.169.254.
- *Forward proxy and CONNECT:* for https the browser asks the proxy for a raw tunnel to `host:443`. The proxy can't read the traffic but can refuse the destination.

**Interview check:**
- *Why isn't validating the URL enough?* — The check runs once on one string; the browser then makes dozens of connections, including redirects, to addresses I never saw.
- *How do you know it works?* — A test serves a page that redirects to, embeds an image from, and opens a WebSocket to a "secret" server, and asserts the secret server got zero requests.

**Files changed:** `src/lib/safety/{address,proxy}.ts`, `src/lib/user-error.ts`, `tests/unit/{address,proxy}.test.ts`

## Public launch 2 — Capturing real websites, and Chromium on Vercel

**What was built:** Page capture now copes with real sites: cookie banners, lazy images, scroll-in animations, pages that never stop loading, and pages that answer with an error. On Vercel it uses a Chromium build made for serverless functions.

**Key decisions:**
- **The window is as tall as a screen, not as tall as the frame.** A section set to `100vh` would otherwise stretch to the height of the whole design.
- **HTTP errors stop the check.** Comparing a design with a "403 Forbidden" page would produce confident nonsense.
- **Dropped two default flags of the serverless package** (`--disable-web-security`, `--allow-running-insecure-content`) and hid the function's environment variables from the browser.
- **Bundled Liberation fonts**, which have the same letter widths as Arial, Times and Courier. Serverless machines have no system fonts.

**Concepts to know:**
- *Network idle:* "no requests for 500 ms". Analytics polling means some pages never reach it, so it is a hint with a time limit.
- *Metric-compatible font:* a different design with identical letter widths, so lines break in the same places.

**Interview check:**
- *Why did tests on port 3100 fail when nothing was wrong?* — An old server from another checkout was still running there and the test runner reused it. The port is now configurable (`E2E_PORT`).

**Files changed:** `src/lib/page/*`, `assets/fonts/*`, `playwright.config.ts`, `tests/e2e/capture-limits.spec.ts`, `tests/helpers/base-url.ts`

## Public launch 3 — Fewer false findings, and no false all-clear

**What was built:** Every result now says how much of the design was found on the page, and names the text it couldn't find. Edited copy is matched and reported. Values that look identical on screen (999px and 9999px corners, 60% black and the matching grey) no longer count as differences.

**Key decisions:**
- **Coverage is part of the result.** Zero matches used to give zero findings, which read as a pass. A technical-PM review agent flagged this as the top risk and I agreed.
- **Three passes for matching text:** exact, then text that runs through inline tags, then similar words nearby or different words in the same spot. Strict passes go first so the loose one can't steal their matches.
- **Use Figma's top paint, not its first.** Figma lists paints bottom to top, so layered fills compared the hidden one.
- **The answer keys are the safety net.** Both still give 7/7 and 4/4 with 0 false positives after the changes.

**Concepts to know:**
- *Bigram (Dice) similarity:* compare two strings by the letter pairs they share. Cheap, order-aware, no dictionary.
- *Alpha compositing:* the colour you see is `front × alpha + back × (1 − alpha)`.

**Interview check:**
- *What is the most dangerous bug in a QA tool?* — Saying "all good" when it checked nothing. A false alarm costs a minute; a false pass costs trust.

**Files changed:** `src/lib/check.ts`, `src/lib/compare/{pair,rules}.ts`, `src/lib/figma/{normalize,url}.ts`, `src/lib/pipeline.ts`, `src/lib/types.ts`, `src/lib/explain/templates.ts`, `tests/unit/check.test.ts`

## Public launch 4 — Import a design from a Figma SVG export, no token needed

**What was built:** A frame exported from Figma as SVG can be compared directly. The importer reads text, fonts, sizes, colours, corner radii and positions. On the Mainit Pa! frame it finds all 7 planted bugs, the same as the API route.

**Key decisions:**
- **SVG as the no-token route.** Figma's API allows View seats up to 20 calls a month and needs a token. Exporting is free. A PNG has no measurable values, and `.fig` is an undocumented format.
- **Work out parents from geometry.** An SVG has no auto layout, so each layer belongs to the smallest rectangle around it.
- **Report each shift once.** Without auto layout, one taller section moves everything below it. The first layer that shows a shift is reported and later ones with the same shift are skipped.
- **Say "not known" instead of guessing.** Figma leaves the weight of variable fonts out of the file, so weight is only compared when it is stated.

**Concepts to know:**
- *Baseline vs box:* SVG places text by the line the letters sit on, CSS by the box around them. The page side is converted to a baseline so both measure the same thing.

**Interview check:**
- *What does the SVG route miss?* — Padding and gaps are inferred instead of read, token names are gone, and weight is sometimes absent. The interface says so.

**Files changed:** `src/lib/design/svg.ts`, `fixtures/mainit-pa/figma-frame.svg`, `tests/unit/svg.test.ts`, `tests/e2e/svg-key.spec.ts`, `tests/helpers/svg.ts`

## Public launch 5 — Security review 1 (after five commits)

**What was built:** I read the new code as an attacker would and closed the gaps: a page whose script never ends, a page tens of thousands of pixels wide, and thousands of identical labels. I also made stacked spacing mistakes in SVG imports report once instead of once per item.

**Key decisions:**
- **A hard deadline that closes the browser.** Playwright's timeouts don't apply while a page script is running, so an endless loop would have held the function until Vercel stopped it.
- **Caps on elements, text length and candidate matches.** Matching compares every design text with every page text, so cost grows with both multiplied together.
- **Tested the importer on a second design it wasn't built for.** It found 3 of 4 bugs, with five rows for one cause. The missing one (font weight) isn't in the file; the repeated rows were a real flaw and are fixed.

**Concepts to know:**
- *Quadratic blow-up:* 3,000 × 3,000 identical labels is 9 million candidate pairs from two small inputs.
- *Held-out test:* a case kept out of development, to see if a rule generalises or was only fitted to the example.

**Interview check:**
- *How do you review your own code for security?* — List what an outsider controls (the link, the page behind it, the design data), then ask for each: can it hang, grow without limit, or point somewhere it shouldn't?

**Files changed:** `src/lib/page/{capture,collect}.ts`, `src/lib/compare/{pair,rules}.ts`, `tests/e2e/{capture-limits,svg-key}.spec.ts`, `tests/unit/check.test.ts`, `fixtures/pricing-card/figma-frame.svg`

## Public launch 6 — Two small APIs: import a design, check a page

**What was built:** `/api/figma` reads a design with the visitor's own token and lists the frames of a whole file. `/api/check` opens the page and compares. Both stream progress line by line and store nothing.

**Key decisions:**
- **Split by who needs the token.** Only one small route ever sees it. Checking again after a fix makes no Figma calls.
- **Streaming instead of storage.** Vercel limits normal responses to 4.5 MB but not streamed ones, so full-page screenshots can go straight to the browser. That removed the planned database, file store and cleanup job.
- **The design sent by the browser is not trusted.** Every field is copied by name with its type checked, and parents must come before children, which also rules out loops.
- **A short queue instead of "busy".** Two browsers run at once per server; the next visitors wait up to 30 seconds. My own parallel tests exposed how unfriendly the first version was.
- **Unexpected errors are logged, not shown.** Visitors get a plain sentence.

**Concepts to know:**
- *NDJSON:* one JSON object per line, so the reader can act on each line as it arrives.
- *Host header attack:* the visitor controls the `Host` header, so building an internal address from it would let them choose the target. The demo address comes from Vercel's own variable instead.
- *Rate limiting in memory:* each server instance counts separately, so it slows one visitor down but isn't a global cap.

**Interview check:**
- *How do you know the token never leaks?* — A test makes Figma fail in six ways with a known fake token and asserts it appears in no response and no log line.
- *What did you give up by storing nothing?* — A hosted link to share. The downloadable report covers most of that.

**Files changed:** `src/app/api/{figma,check}/route.ts`, `src/lib/{http,limits,demo}.ts`, `src/lib/design/parse.ts`, `src/lib/figma/client.ts`, `next.config.ts`, `scripts/{bundle-size,build-demo-design}.ts`, `tests/unit/{figma-route,check-route}.test.ts`; removed `src/app/api/run`

## Public launch 7 — The checker page

**What was built:** One page with two steps: add your design, add your website. It accepts a Figma link (file or frame), dropped files, or a pasted frame, checks several screens in a row, and gives a report to download. The home page starts a live demo in one click.

**Key decisions:**
- **Every dead end says what to do next.** A `.fig` file, a plain Ctrl+C from Figma, an SVG with outlined text and a used-up API allowance each get their own instructions.
- **Three verdicts, not two.** "Differences found", "no differences", and "this doesn't look like the same screen" when under half the text matched.
- **The same difference on many layers is one row.** One font that fails to load would otherwise fill the list.
- **The pixel diff runs in the visitor's browser**, so the design picture is never uploaded.
- **The report escapes everything.** Its text comes from someone else's page, so it could otherwise carry a script to whoever opens it.

**Concepts to know:**
- *XSS through a report:* page text placed into HTML unescaped would run as code on the reader's machine.
- *Object URL:* a temporary address for data in the browser's memory. It has to be released or the memory stays in use.

**Interview check:**
- *How did you reduce friction?* — I counted what a visitor must do before the first result: demo, one click; upload, no token or account; link, one token. Then I tested each wrong turn.

**Files changed:** `src/app/{page,check/page}.tsx`, `src/components/{Checker,DesignStep,CheckResult,CompareView,FindingsList,ResultsViewer}.tsx`, `src/lib/client/*`, `src/lib/report.ts`, `tests/e2e/checker.spec.ts`; removed `/run`

## Public launch 8 — CI, a smoke test, and docs for strangers

**What was built:** Every push now runs all tests on Linux, and runs the built site inside AWS's Lambda image with Vercel's memory, CPU and disk limits. The README explains the tool to someone who has never seen it. `docs/OWNER-TODO.md` lists what only I can do.

**Key decisions:**
- **Test the hosted setup without the host.** Preview builds are behind my Vercel login, so a container with the same operating system, limits and read-only disk is the closest check. It found all 7 bugs in 5.9 s cold and 3.1 s warm.
- **One smoke script for both.** `npm run smoke -- <address>` works on CI and on the live site.
- **Turn off font hinting everywhere.** CI showed that desktop Chromium on Linux rounds letter widths, which made buttons 4px wider and produced false findings.

**Concepts to know:**
- *Smoke test:* a short check that the main path works on a real deployment, as opposed to testing every case.
- *Font hinting:* nudging letters onto whole pixels for sharpness, which changes their widths.
- *Cold start:* the first request to a new server instance, which also has to unpack Chromium.

**Interview check:**
- *It passed on your machine. Why bother with CI?* — It failed on Linux for a reason I couldn't see on a Mac, and it would have hit anyone running the tool there.

**Files changed:** `.github/workflows/ci.yml`, `scripts/smoke.ts`, `src/lib/page/launch.ts`, `README.md`, `DECISIONS.md`, `docs/{OWNER-TODO,case-study}.md`

## Public launch 9 — Security review 2, by an independent agent

**What was built:** A second reviewer that hadn't written the code went through it and found 12 problems. All 12 are fixed, and the serious ones have tests.

**Key decisions:**
- **Measure the page from an isolated world.** The measuring script ran alongside the page's own code, so a page could redefine `Array.push` and feed back parent links that form a loop. The comparison would then never end, freezing every visitor on that server. An isolated world has its own untouched built-ins.
- **Validate it anyway.** Data from the browser is now checked like data from the visitor.
- **Cap the slow step separately.** My first cap counted comparisons but each one could be 7,000 letters long. The reviewer measured about 170 seconds of blocking. Now it compares 200 letters and stops at 50,000.
- **Unpack Chromium once.** Two visitors arriving at a new server together could have started a half-unpacked browser.

**Concepts to know:**
- *Isolated world:* a second JavaScript environment on the same page, used by browser extensions. Same document, separate globals.
- *Blocking the event loop:* Node runs JavaScript on one thread. One slow synchronous loop stops every request, and timers too, so a timeout can't rescue it.
- *Uncaught exception:* an error thrown inside a callback skips the surrounding try/catch and can end the whole process.

**Interview check:**
- *Your first review missed these. Why?* — I looked at what visitors send and treated what my own script returned as trusted. The script ran on the attacker's page, so its output was attacker input too.

**Files changed:** `src/lib/page/{parse,capture,launch}.ts`, `src/lib/compare/pair.ts`, `src/lib/{check,http}.ts`, `src/lib/design/parse.ts`, `src/lib/safety/{address,proxy}.ts`, `src/lib/figma/client.ts`, `src/app/api/{check,figma}/route.ts`, `src/components/Checker.tsx`, tests

## Public launch 10 — The first deploy failed, and why CI hadn't noticed

**What was built:** After the merge, `/api/check` crashed on Vercel. One file, `playwright-core/browsers.json`, was missing from the deployment. It is now included, and CI tests the exact set of files a deployment contains.

**Key decisions:**
- **Fix the test as well as the bug.** The CI container had the whole `node_modules` folder, so nothing could be missing. It now runs Next's standalone output, which holds only traced files. I confirmed it fails without the fix.

**Concepts to know:**
- *File tracing:* Next.js follows imports to decide which files to deploy. A file opened by a path built at run time is invisible to it and must be listed by hand.

**Interview check:**
- *Tell me about a deploy that went wrong.* — The container check passed because it was more generous than production. The smoke test caught it within a minute of going live. I reproduced it, then made the test as strict as production.

**Files changed:** `next.config.ts`, `scripts/standalone.sh`, `.github/workflows/ci.yml`

## Public launch 11 — A check that never ended

**What was built:** During the live smoke test one check got no final answer within two minutes. Every check now ends soon after its 75-second deadline, even if the browser never starts or refuses to close. The smoke test now reports a stalled check and the stage it reached, instead of crashing.

**Key decisions:**
- **Race the deadline against the work.** The old deadline started after the browser launched, and worked by closing the browser. It could not help if the launch stalled (Playwright waits 3 minutes by default) or if closing stalled.
- **Say what isn't known.** The same request then worked 8 times out of 8, so I could not reproduce the hang. These are two real gaps that would look the same, not a proven cause.

**Concepts to know:**
- *Promise.race:* settles as soon as the first of several promises does. The losers keep running, so they still need cleaning up.
- *Cooperative cancellation:* asking something to stop only works if it can still listen. A deadline must not depend on the thing it is guarding.

**Interview check:**
- *How do you handle a bug you can't reproduce?* — Look for code paths that could cause the symptom, prove each with a failing test, fix those, and add enough reporting to identify it next time. Then say plainly that the original cause is unconfirmed.

**Files changed:** `src/lib/page/capture.ts`, `scripts/smoke.ts`, `tests/unit/capture-deadline.test.ts`, `docs/OWNER-TODO.md`
