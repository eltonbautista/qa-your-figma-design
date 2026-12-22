# Figma-to-code QA

Compare a Figma design with the live page built from it. You get a list of what differs (colours, type, spacing, size, position, corner radius and text), each one outlined on both pictures. It's for the handoff stage, when a designer or developer wants to know where the build drifted from the design.

**Use it:** [qa-your-figma-design.vercel.app](https://qa-your-figma-design.vercel.app). Free, no account, nothing stored.

![Results viewer for the Mainit Pa! example](docs/images/viewer.png)

## Use it on your own page

**1. Add your design**, one of these ways:

| | You need | You get |
|---|---|---|
| **Figma link** to a file or a frame | A [Figma access token](https://help.figma.com/hc/en-us/articles/8085703771159-Manage-personal-access-tokens) with only the `file_content:read` scope | Everything measured. For a whole file, pick up to 8 screens from a list |
| **SVG export**, dropped in or pasted | Nothing. In Figma's export panel untick **Outline text** and tick **Include "id" attribute** | Nearly the same. Spacing is worked out from positions, and font weight is often missing from the file |
| **PNG export** | Nothing | Pictures to compare by eye (slider, overlay, changed pixels). No list |

**2. Paste the link to your page.** It must be online and open to anyone. Preview links work. Pages behind a login don't. The page opens at the width of your frame, so a 390px frame checks your mobile layout.

**3. Read the results**, fix the page, press **Check again**, and download the report to share.

`.fig` files can't be read: the format is private to Figma. Use the file's link, or select all frames and export them as SVG.

### What happens to your data

- Your Figma token goes to this site's server, is used for that import only, and is never stored or logged.
- Your design's measurements and your page link are sent to the server for the check and then dropped. The design picture is never sent when you upload files.
- Results live in your browser tab. Close it and they are gone, unless you downloaded the report.

## How it works

```mermaid
flowchart LR
  L[Figma link + token] --> F["/api/figma"] --> D[Design in the browser]
  S[SVG or PNG file] --> D
  D -->|measurements| C["/api/check"]
  P[Page link] --> C
  C --> G[Guard proxy] --> W[(Website)]
  C -->|findings + screenshot| V[Viewer, pixel diff, report]
  D -->|picture| V
```

1. **Import.** `/api/figma` fetches the frame from the Figma API and reduces it to a plain list of elements (box, fills, text style, radius, layout). An SVG is read in the browser into the same shape.
2. **Capture.** `/api/check` opens the page in Chromium at the frame's width, hides common cookie banners, scrolls once to load lazy content, and collects every visible element's computed styles and box, plus a full-page screenshot.
3. **Pairing.** Text layers are matched to page elements by their text: exact first, then similar words nearby or different words in the same place. Containers are paired through their paired children. If under half the text is found, the result says so instead of giving a verdict.
4. **Comparison with tolerances.** Paired elements are compared per category, with small tolerances for rounding. Contrast is not a category of its own: when a text colour differs, the finding gets a note with the WCAG contrast ratio on each side (design colour against the design background, page colour against the page background). Knock-on suppression folds size differences into the nearest non-root ancestor that has a finding, so one cause is reported once. The root frame is never size-checked, because it pairs with the page's outer wrapper, whose height follows the content.
5. **Pixel diff.** The two pictures are compared with `pixelmatch` in your browser.
6. **Explanations.** The website explains findings with templates, not AI. The command line can use Claude instead when `ANTHROPIC_API_KEY` is set.

**Opening strangers' links safely.** All of the browser's traffic goes through a small proxy that looks up each address itself and refuses anything that isn't an ordinary public website, including redirects and embedded files. See `src/lib/safety/`.

## The demo and the answer key

The repo includes a small demo site, "Mainit Pa!", at `/demo/mainit-pa`. It is the implemented page. The matching Figma file was generated with 7 planted defects, listed in [`fixtures/mainit-pa/BUGS.md`](fixtures/mainit-pa/BUGS.md) and machine-readable in [`fixtures/mainit-pa/expected.json`](fixtures/mainit-pa/expected.json).

Result on the recorded fixture: **7 of 7 planted bugs found, 0 false positives.** One of them (a fixed-width text box) produces two findings on the same layer, and one extra width finding on a step card is a real difference that is not in the answer key. Both are explained in [DECISIONS.md](DECISIONS.md) and neither counts as a false positive.

A second, smaller example for practice, a pricing card whose mistakes are in the page rather than in Figma, is described in [docs/practice.md](docs/practice.md). Its own answer-key test finds 4 of 4 with 0 false positives.

The answer-key test checks this on every run. It runs the pipeline on the recorded Figma fixture, requires every bug node to have a top-level finding of the expected category, and fails on any top-level finding outside the bug nodes:

```
npm run e2e -- answer-key
```

The same frame imported from its SVG export, with no token, also shows all 7 (`npm run e2e -- svg-key`). On the pricing card, which the importer wasn't built against, it shows 3 of 4: font weight isn't in the file.

## Run it yourself

Node 20.9 or newer.

```
npm install
npx playwright install chromium
npm run dev
```

Open `http://localhost:3000`. No configuration is needed. When run this way it can also check pages on `localhost`, which the hosted site refuses.

There is also a command line, which reads `FIGMA_TOKEN` from `.env.local` and writes to `public/examples/<slug>/`:

```
npm run qa -- --figma "<frame link>" --page http://localhost:3000/demo/mainit-pa --slug my-page --ignore "Art/*"
```

Add `--fixture fixtures/mainit-pa` to run offline on the recorded Figma data.

## Deploy

Import the repo in Vercel and deploy with the default settings. No environment variables, database or paid plan are needed.

- `QA_RUN_MODE=off` pauses live checks. The saved example keeps working.
- Each server instance limits visitors on its own (12 checks and 30 imports per 10 minutes). For a site-wide limit, add a rate-limit rule for `/api/check` in Vercel's Firewall settings.
- Check a deployment with `npm run smoke -- https://your-site.vercel.app`.

## Tests

```
npm test        # unit tests
npm run e2e     # browser tests: capture, checker, viewer, answer keys
```

`npm run e2e` builds and serves the app on port 3100. Set `E2E_PORT` if something else is using it. CI also runs the built site inside AWS's Lambda image with Vercel's memory, CPU and disk limits.

## Limitations

- **Text is the anchor.** Boxes and images with no text in or around them aren't compared. Images, icons, shadows and gradients aren't measured; look at the pixel diff for those.
- **One state of one page.** No hover states, open menus or logged-in pages.
- **Some sites block automated browsers.** You get an error or a "this doesn't look like the same screen" result.
- **Fonts.** The server has web fonts plus stand-ins for Arial, Times and Courier. Pages using other system fonts can wrap differently.
- **Animated or personalised pages** can differ between checks.
- Designs up to 12,000px tall, and up to 1,000 rows in a result.
- Size findings fold under any ancestor that has a finding, so a child's own size difference can end up inside its parent's.
- The root frame's height isn't checked, since page height follows the content.
- Two accepted risks: Chromium runs without its own sandbox on Vercel, as serverless hosts require (its environment variables are hidden from it and nothing is stored on the machine), and rate limits are per server instance.

The matching rules and tolerances are in [DECISIONS.md](DECISIONS.md).

## Docs

- [Public launch plan](docs/superpowers/plans/2026-12-22-public-launch.md), [build log](docs/build-log.md), [case study](docs/case-study.md)
