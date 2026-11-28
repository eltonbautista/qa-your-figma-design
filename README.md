# Figma-to-code QA

A tool that compares a Figma frame with the web page built from it and lists the differences it can measure: colors, spacing, typography, corner radius, size, position and text content. Text-colour findings also carry a contrast note. Each finding names the Figma layer, shows the design value next to the page value, and links to a pixel diff. It is built for the handoff stage, where a developer or designer wants a quick, checkable list of where an implementation drifted from the design.

**Live demo:** [qa-your-figma-design.vercel.app](https://qa-your-figma-design.vercel.app). Start with the [saved Mainit Pa! comparison](https://qa-your-figma-design.vercel.app/results/mainit-pa-fixture).

![Results viewer for the Mainit Pa! example (recorded fixture run)](docs/images/viewer.png)

## How it works

1. **Figma REST to normalised tree.** The frame's node tree and a PNG render are fetched from the Figma API, then reduced to a plain list of elements (box, fills, text style, radius, layout).
2. **Playwright capture.** The page is opened at the frame's width and every visible element's computed styles and bounding box are collected, plus a full-page screenshot.
3. **Pairing.** Figma text layers are matched to page elements by their text, and containers are paired through their paired children. Elements without text and without paired children stay unpaired.
4. **Comparison with tolerances.** Paired elements are compared per category, with small tolerances for rounding. Contrast is not a category of its own: when a text colour differs, the finding gets a note with the WCAG contrast ratio on each side (design colour against the design background, page colour against the page background). Knock-on suppression folds size differences into the nearest non-root ancestor that has a finding, so one cause is reported once. The root frame is never size-checked, because it pairs with the page's outer wrapper, whose height follows the content.
5. **Pixel diff.** The Figma render and the page screenshot are compared with `pixelmatch` and saved as `diff.png`.
6. **Explanations.** Claude writes a plain-language explanation for each finding, constrained to the measured values. If there is no API key, or the response fails validation, a template explanation is used. Each result records which one was used in `explainedBy`.

## The demo and the answer key

The repo includes a small demo site, "Mainit Pa!", at `/demo/mainit-pa`. It is the implemented page. The matching Figma file was generated with 7 planted defects, listed in [`fixtures/mainit-pa/BUGS.md`](fixtures/mainit-pa/BUGS.md) and machine-readable in [`fixtures/mainit-pa/expected.json`](fixtures/mainit-pa/expected.json).

Result on the recorded fixture: **7 of 7 planted bugs found, 0 false positives.** One of them (a fixed-width text box) produces two findings on the same layer, and one extra width finding on a step card is a real difference that is not in the answer key. Both are explained in [DECISIONS.md](DECISIONS.md) and neither counts as a false positive.

A second, smaller example for practice, a pricing card whose mistakes are in the page rather than in Figma, is described in [docs/practice.md](docs/practice.md). Its own answer-key test finds 4 of 4 with 0 false positives.

The answer-key test checks this on every run. It runs the pipeline on the recorded Figma fixture, requires every bug node to have a top-level finding of the expected category, and fails on any top-level finding outside the bug nodes:

```
npm run e2e -- answer-key
```

The saved examples are in `public/examples/`:

- `mainit-pa-fixture`: the pipeline run on the recorded Figma data (`--fixture fixtures/mainit-pa`), with the demo page served locally. Explanations are template-based because no API key was set.

A run against the live Figma REST API was not saved yet: the Figma token's rate limit was exhausted (HTTP 429, `Retry-After` of about 4.6 days on the Starter plan) when I tried. Once it clears, the CLI command in [Run locally](#run-locally) below (with `--slug mainit-pa`) produces it.

## Run locally

Requirements: Node 20 or newer, and a Figma personal access token if you want to use the live API.

```
npm install
npx playwright install chromium
cp .env.example .env.local
```

Fill in `.env.local`:

- `FIGMA_TOKEN`: a Figma personal access token (needed for live runs, not for `--fixture`).
- `ANTHROPIC_API_KEY`: optional. Without it the tool uses template explanations. With it, findings are explained by Claude and `explainedBy` is `claude`.
- `QA_ALLOW_RUNS`: set to `true` to enable the `/run` form and `/api/run`. Leave it empty on any public deployment.

Start the app and open `http://localhost:3000`:

```
npm run build
npm run start -- -p 3000
```

Run the CLI against a live Figma frame:

```
npm run qa -- \
  --figma "https://www.figma.com/design/EwUt6aOlPH32JWYOH5Xr6Z/Untitled?node-id=1-198" \
  --page http://localhost:3000/demo/mainit-pa \
  --slug mainit-pa \
  --ignore "Hero Illustration,Art/*,Banig Divider,Sun Mark"
```

Output goes to `public/examples/<slug>/` (`result.json`, `figma.png`, `page.png`, `diff.png`). Under `npm run dev` it is viewable at `/results/<slug>` straight away. The results pages are generated at build time, so after `npm run build && npm run start` you need to rebuild before a new slug shows up. `--ignore` skips layers by name; `*` matches a suffix. To run offline against the recorded Figma data, add `--fixture fixtures/mainit-pa`. To rerun with Claude explanations, set `ANTHROPIC_API_KEY` in `.env.local` and run the same command again.

With `QA_ALLOW_RUNS=true`, the `/run` page offers the same thing as a form.

## Tests

```
npm test        # unit tests (vitest)
npm run e2e     # Playwright: demo page, capture, viewer, answer key
```

`npm run e2e` builds and serves the app on port 3100 by itself.

The capture test writes the captured page elements to a temp directory, so normal runs leave the committed fixtures alone. To re-record `fixtures/mainit-pa/page-elements.json` (after changing the demo page, for example), run:

```
RECORD_FIXTURES=1 npm run e2e -- capture
```

## Deploy

The demo is deployed on Vercel at https://qa-your-figma-design.vercel.app. It needs no environment variables:

1. Push the repo to GitHub.
2. In Vercel, choose "Add New Project" and import the repo.
3. Keep the default Next.js settings and build command, then deploy. Each push to `main` redeploys.

Without `QA_ALLOW_RUNS`, `/run` is hidden and `/api/run` returns 403, so a public deployment can only show the saved examples (`/`, `/results/mainit-pa-fixture`, `/demo/mainit-pa`). Running new comparisons needs Chromium and a Figma token, so it is meant for local use.

## Limitations

- One desktop viewport per run. No mobile or breakpoint comparison.
- Pairing is anchored on text. Elements with no text and no paired children (plain boxes, images) are not paired and so are not compared.
- It compares a design with a page. It does not lint the Figma file by itself (detached styles, missing auto layout).
- The pairing and tolerance heuristics are documented in [DECISIONS.md](DECISIONS.md) and will not suit every design.
- Size findings fold under any non-root ancestor that has a finding of any category, so a child's real size difference can end up collapsed under an unrelated finding on its parent.
- The root frame is never size-checked (its page counterpart is the outer wrapper, whose height follows the content), so a page that is taller or shorter than the frame is only visible in the pixel diff.
- The `/run` page is static, so its enable flag (`QA_ALLOW_RUNS`) is read at build time; change it and rebuild. `/api/run` reads it on every request, and also requires a JSON content type and, when an `Origin` header is sent, an origin that matches the host.
- Page colours that Chromium reports as `rgb()`/`rgba()` are parsed directly. Any other colour syntax (`oklch()`, `lab()`, `color(srgb …)`, as Tailwind v4 emits) is normalised to sRGB by painting it on a 1×1 canvas and reading the pixel back, so out-of-gamut colours are clipped and semi-transparent ones lose a little precision (8-bit alpha).
- The Claude explanation path is covered by unit tests with mocked responses. The saved example uses the template fallback, since no API key was set when it was captured.

## Docs

- [Design](docs/superpowers/specs/2026-11-28-figma-to-code-qa-design.md)
- [Plan](docs/superpowers/plans/2026-11-28-figma-to-code-qa.md)
- [Build log](docs/build-log.md)
- [DECISIONS.md](DECISIONS.md)
