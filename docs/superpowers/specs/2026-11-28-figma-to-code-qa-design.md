# Figma-to-Code QA Tool — Design

Date: 2026-11-28
Status: draft, awaiting approval

## Intent

A portfolio project showing that I can build a design QA tool. You give it a Figma frame URL and a page URL. It screenshots the page, pulls the frame from Figma, shows the two side by side with a slider/overlay/diff view, and lists the differences (spacing, colours, font sizes and so on) in plain English.

The audience is people reviewing my portfolio: hiring managers and engineers. They will look at saved example results on a hosted demo and read the repo and case study. They will not run it themselves. The strongest evidence that it works is a planted-bug demo: a Figma file with 7 known defects, a page built to the clean spec, and a tool that finds all 7.

## Goals

- Given a Figma frame URL and a page URL, produce one **result**: Figma render, page screenshot, pixel-diff image, and a list of mismatches, each with a plain-language explanation.
- Find the 7 bugs in `fixtures/mainit-pa/BUGS.md` (machine-readable in `fixtures/mainit-pa/expected.json`) when run against the Mainit Pa! frame and the clean demo page, with few false positives.
- A hosted, read-only demo site showing saved results.
- An automated test that proves the 7-of-7 result without network access.
- 12–20 hours total.
- Every plan task produces a `docs/build-log.md` entry (see `CLAUDE.md`).

## Non-goals

- Visitors running new comparisons on the hosted site.
- Mobile or multiple breakpoints. One frame and one viewport width per run.
- Figma "lint" checks that need no page: detached styles and components, layer names, missing auto layout. These are listed as future work. The tool may mention them as a likely cause, but doesn't detect them as their own category.
- Auto-fixing code or the design.
- Auth, accounts, a database, run history.

## Anti-goals (would make this a failure even if it technically works)

- **Claude inventing mismatches.** Claude only explains and groups differences that the code measured. It never adds findings of its own. Every item shown traces back to a measured value pair.
- A wall of false positives that buries the real 7.
- Results that change between runs on the same inputs (apart from wording).
- A demo that needs my Figma token or Claude key to view.

## Constraints

- Stack: Next.js (App Router) + React + TypeScript.
- Page capture uses Playwright, and only runs locally or in tests, never on the host.
- The Figma file is read through the **Figma REST API** with a personal access token (`FIGMA_TOKEN`). The Figma MCP was used only to explore the file during design.
- Explanations come from the **Claude API** (`ANTHROPIC_API_KEY`).
- Hosting is static-friendly (Vercel free tier).
- Demo Figma file: `https://www.figma.com/design/EwUt6aOlPH32JWYOH5Xr6Z/Untitled?node-id=1-198`, frame `Desktop / 1440` (1440×2570). Fonts are Fraunces and Bricolage Grotesque (Google Fonts). The colour and text styles are listed in `expected.json` and in the Figma file's styles.

- **Secrets:** `FIGMA_TOKEN` and `ANTHROPIC_API_KEY` live only in `.env.local`. The owner creates that file by hand, and it's gitignored from the first commit. Keys are never pasted into chat or committed, and no code or script prints them or writes them to logs, fixtures or results. A `.env.example` lists the variable names with empty values. The first task records `fixtures/mainit-pa/figma-nodes.json` with a script that reads the token from the environment. Before saving, the fixture is checked to contain nothing but the API response.

## Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | **Structured comparison.** Pull exact values from the Figma node tree and from the page's DOM and computed styles, pair them up, and compare with tolerances. Claude writes the explanations. | Reliable on 1px and one-shade differences, testable against `expected.json`, deterministic. Pairing elements is the hard part. | **Chosen** |
| B | Vision only: send both screenshots to Claude and ask for differences. | Fastest to build, but likely misses bugs #1, #2 and #5, varies between runs, and can't be tested properly. | Rejected |
| C | A plus vision on pixel-diff areas that no element pair explains. | Catches more, but adds about 2h and some non-determinism. | Future work |

Also decided:
- **Demo mode:** a hosted, read-only site of saved results, chosen over live public runs. Live runs would need a Playwright-capable host, a shared token and abuse protection (+4–6h).
- **Demo content:** my own planted-bug Figma file (Mainit Pa!), chosen over public community files, so the right answers are known in advance.
- **Scope of findings:** design-vs-page only ("Option A" in conversation). The Figma-only hygiene parts of bugs #1, #3, #4 and #5 are noted as out of scope.

## How it works

```
Figma URL ──► Figma REST: node tree + PNG render ──► normalise ──┐
                                                                  ├─► pair elements ─► compare ─► Claude explains ─► result folder
Page URL  ──► Playwright: screenshot + DOM/computed styles ──────┘                                                 (json + 3 pngs)
                                                                                                                        │
                                                         Next.js result viewer (slider / overlay / diff + list) ◄───────┘
```

### 1. Inputs
- Parse the Figma URL into `fileKey` and `nodeId` (`node-id=1-198` becomes `1:198`; support branch URLs).
- The page URL is any URL Playwright can reach. For the demo, it's the clean page served by this same Next.js app.

### 2. Figma side
- `GET /v1/files/:key/nodes?ids=:nodeId` for the node tree, and `GET /v1/images/:key?ids=:nodeId&format=png&scale=1` for the render. Download the render.
- Flatten into `DesignElement[]`, with positions relative to the frame's top-left: id, name, layer path, type, box (x, y, w, h), visibility, text content, font family/size/weight/line height/letter spacing, text truncation, solid fill colour, stroke colour, corner radius, and for auto-layout frames: direction, gap and padding. Instance children keep their compound IDs (`I1:408;1:192`).
- Skip hidden nodes and their children (the hidden `Art/*` variants in card 3, for example).
- **Ignore illustration subtrees.** They are configurable by layer name. The demo uses `Hero Illustration`, `Art/*`, `Banig Divider` and `Sun Mark`. Inside them only the pixel diff applies, no element checks.
- Keep the file's style names and values (`Ube/700 → #5A2A86`, `Heading/H3 → 22/600`) so findings can name the nearest token.

### 3. Page side
- Launch Chromium with viewport width = frame width and height = frame height. Wait for `document.fonts.ready` and network idle. Take a full-page screenshot, then crop or pad it to the frame size.
- From the DOM, collect visible elements: bounding box, text content (direct text only), computed `color`, `background-color`, `border-*-radius`, `border-color`, `font-*`, `line-height`, `letter-spacing`, and whether the text is visually truncated (`scrollWidth > clientWidth` with ellipsis).

### 4. Pairing (the core logic)
1. **Text layers to text elements:** normalise the text (whitespace, case). Pair on exact match first, then on prefix match (so a truncated "Delivery a…" still pairs with "Delivery areas"). If there are several candidates, pick the closest box.
2. **Containers:** a Figma frame pairs with the lowest common DOM ancestor of its paired children, preferring the candidate whose box is closest in size.
3. Leave unpaired elements out of the comparison. Record the count in the result for transparency, but don't show it as a finding.

### 5. Comparison rules
Measure geometry rather than trusting CSS: compute gap and padding from the children's boxes on both sides, so they compare correctly however the page's CSS achieves them.

| Category | Check | Tolerance |
|---|---|---|
| colour | text colour, fill/background, stroke/border | exact RGB (bug #1 differs by 1 per channel). Report the nearest token. |
| typography | font size, weight, line height, letter spacing, family | exact (±0.5 for line height and letter spacing) |
| spacing | gap between auto-layout children, padding | ±0.5px |
| position | child offset inside a paired container | ±1px |
| size | width/height of paired elements | ±1px, reported only when position doesn't already explain it |
| radius | corner radius | exact |
| text | truncated in one and not the other, or different text | — |

**Knock-on suppression** (my call). One real difference shouldn't produce a cascade of findings:
- Position is measured **relative to the previous sibling** (or the parent's padding edge for the first child), not to the frame. A 23px gap then gives one gap finding, not a position finding on every card after it.
- Size is compared only where the Figma layer has a **fixed** size: fixed-width text, fixed-size frames and fills. Hug-width text (auto-resize `WIDTH_AND_HEIGHT`) is never size-checked, because Figma and Chromium measure text slightly differently. Bug #7 still shows up through the text/truncation rule.
- If a container has a finding, findings on its descendants are attached to it as `related` (shown collapsed under the parent) instead of being listed as findings of their own.

The answer-key test counts only top-level findings, so `related` ones never count as false positives.

When a colour finding involves text, also compute the WCAG contrast ratio against the background on each side. The result is wording, for example "1.8:1 in the design, 6.0:1 on the page".

The tool reports **differences**, not which side is wrong. Wording is neutral ("design: 23px, page: 24px"). A finding can say which side matches a token, for example "the page matches `Ube/700`, the design is one shade off".

### 6. Explanations (Claude)
- Input: the measured mismatch list (IDs, categories, both values, layer paths, nearest tokens) and the style list. No images.
- Output: structured JSON keyed by mismatch ID (`title`, `explanation`, `likelyCause`), plus a short overall summary. The code checks that every returned ID exists and drops anything else, which enforces the "no invented findings" anti-goal.
- If no key is set or the call fails, fall back to a template explanation per category, so the tool still works without the Claude API.

### 7. Result format
`examples/<slug>/` (served from `public/` for the demo):
- `result.json`: inputs, timestamp, frame size, mismatches (each with id, category, figma node id and path, page selector, property, design value, page value, both boxes, explanation), unpaired counts, summary.
- `figma.png`, `page.png`, `diff.png` (pixelmatch heatmap at the same size).

### 8. Viewer (Next.js)
- `/` shows the example list with a thumbnail and the finding count.
- `/results/[slug]` has a compare area with three modes: **slider** (drag to reveal design vs page), **overlay** (opacity control) and **diff** (heatmap). Beside it, the findings list is grouped by category. Clicking a finding outlines its box on the images and scrolls to it.
- `/demo/mainit-pa` is the clean Mainit Pa! page itself (the "live page"). It's hosted too, so reviewers can see what was tested.
- Local-only **Run** form (Figma URL, page URL, slug), backed by an API route that refuses to run unless `QA_ALLOW_RUNS=true`. There's also a CLI (`npm run qa -- --figma … --page … --slug …`) that calls the same pipeline function.

### 9. The demo page
Built to the **clean** spec, meaning what BUGS.md calls "Expected": Ube/700 button, 24px card gap, Heading/H3 titles, radius 20 on all cards, step 3 identical to steps 1–2, Legal in Ink/600, hug-width nav links. Everything else should match Figma within tolerance, so any extra finding is a real fidelity issue in the page or a tool bug. Both get fixed or explained.

## Testing

- **Unit (Vitest):** URL parsing, Figma normalisation, pairing, each comparison rule, contrast maths, and validation of Claude's output (unknown IDs are dropped).
- **Recorded fixtures:** save the Figma `nodes` JSON response and the render once, as `fixtures/mainit-pa/figma-nodes.json` and `figma-frame.png` (the PNG already exists), so tests run offline with no token.
- **Answer-key test:** run the pipeline (with Claude mocked) against the recorded Figma data and the demo page served locally through Playwright. Assert each of the 7 bugs in `expected.json` appears (matched on figma node id + category) with the expected values. Assert false positives (findings matching no bug and not in `unlisted`) are ≤ 2, aiming for 0. Report the unlisted step-3 width finding without requiring it.
- **Manual:** run once for real with tokens, save it as the `mainit-pa` example, and check the viewer by hand. For the case study, optionally fix bug #2 in Figma and re-run to show it clear.

## Decided by me (check these)

- Results live in the repo as static files. No database.
- Neutral "design vs page" wording. The tool doesn't assume Figma is right.
- Ignore list for illustration layers, configured per example.
- Exact match on colour and font values (needed to catch bugs #1 and #3).
- Template fallback when the Claude API isn't available.
- Step 3's narrower width (not in BUGS.md) counts as a valid extra finding.
- Local-only run form plus CLI. Both call one pipeline function.
- Knock-on suppression: position measured against the previous sibling, size checked only on fixed-size layers, descendant findings attached to their parent as `related`.

## Left to the builder

- Package choices for PNG handling and diffing (pixelmatch/pngjs are the obvious ones), the styling approach for the viewer, and the component structure.
- Which Claude model, and the structured-output mechanism. Load the `claude-api` skill before writing that code.
- Exact DOM-collection script details and selector generation.
- How to serve the demo page during the Playwright test (Next dev/start server or a static export).
- Task breakdown and order, keeping each task log-able and committable.
