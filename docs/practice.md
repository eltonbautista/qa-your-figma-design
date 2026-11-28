# Practice run: the pricing card

A second, small example for rehearsing the tool the way you'd use it on a design someone hands you. It's the reverse of Mainit Pa!: here the **Figma frame is correct** and the **page has the mistakes**, which is the usual real-world case.

- **Figma frame:** [Practice / Pricing card](https://www.figma.com/design/EwUt6aOlPH32JWYOH5Xr6Z/Untitled?node-id=5-65) (node `5:65`, to the right of the Mainit Pa! frame)
- **Page:** `/demo/pricing-card` (`src/app/demo/pricing-card/`)
- **Answer key:** [`fixtures/pricing-card/BUGS.md`](../fixtures/pricing-card/BUGS.md). Don't read it until after your run.

## 1. Start the app

```bash
npm run dev
```

Open http://localhost:3000/demo/pricing-card and compare it with the Figma frame by eye first. Can you spot anything? (Most people find one or two of the four.)

## 2. Run the tool

**Offline, works now.** This uses the Figma data recorded in `fixtures/pricing-card/`:

```bash
npm run qa -- \
  --figma "https://www.figma.com/design/EwUt6aOlPH32JWYOH5Xr6Z/Untitled?node-id=5-65" \
  --page http://localhost:3000/demo/pricing-card \
  --slug pricing-card \
  --fixture fixtures/pricing-card
```

**Live, once Figma's rate limit clears.** Drop `--fixture`, and the tool calls the Figma API with your `FIGMA_TOKEN`:

```bash
npm run qa -- \
  --figma "https://www.figma.com/design/EwUt6aOlPH32JWYOH5Xr6Z/Untitled?node-id=5-65" \
  --page http://localhost:3000/demo/pricing-card \
  --slug pricing-card-live
```

## 3. Read the results

Open http://localhost:3000/results/pricing-card. Then:

1. Read the summary line and count the findings.
2. Click each finding to highlight it on the screenshots.
3. Use the slider and overlay views on the button, and the diff view on the gap between card items.
4. Now open `BUGS.md` and check: did it find all 4, and nothing else?

## 4. Say it out loud

Practise explaining one finding the way you would in an interview, for example:

> "The button's background is `#6B3A99` on the page but `#5A2A86` in the design. The tool tells me the design uses the Ube/700 token, and the page colour isn't that token. So someone hard-coded a hex value instead of using `var(--ube-700)`. The fix is in the CSS, not in Figma."

## Using it on a design you're handed

1. **Get a frame link.** In Figma, right-click the frame, choose "Copy link to selection", and check the link has `node-id=` in it.
2. **Make sure your token can see the file.** The file must be shared with the account that owns `FIGMA_TOKEN`, or duplicated into your drafts.
3. **Point it at the built page:** localhost, staging or a public URL. The page is opened at the frame's width.
4. **Skip decoration.** Add `--ignore "Hero Image,Icon/*"` for illustrations and icons that have no text, since the pixel diff covers those.
5. **If there's no built page,** say so plainly: the tool compares a design to its implementation. Checking the Figma file on its own (lint) is listed as future work.

**Before an interview,** do a live run the day before and keep the result. Figma's free-plan API limits are low, and a 429 response in the middle of a demo is avoidable.

## How this example was made

- The frame was built through the Figma MCP from the file's existing colour and text styles.
- The page was then built to match it, and the tool reported **0 differences** on the clean page.
- Four mistakes were then planted in `page.module.css`, each marked "planted bug".
- `tests/e2e/practice-key.spec.ts` checks that all 4 are found with 0 false positives.

The Figma REST API was rate-limited when this was set up. So `figma-nodes.json` was exported through the plugin API in the REST `/nodes` shape, and `figma-frame.png` is a 1× render from the MCP. Once the limit clears, re-record both with the real API, then rerun `npm run e2e -- practice-key`:

```bash
npx tsx scripts/record-figma.ts --url "https://www.figma.com/design/EwUt6aOlPH32JWYOH5Xr6Z/Untitled?node-id=5-65" --out-dir fixtures/pricing-card --png
```
