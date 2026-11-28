# Decisions

Calls made while building without check-ins. The newest go at the bottom.

1. **"Point the tool at a Figma frame" still compares against a page.** The approved design (Approach A) measures design-vs-page. The repo's clean Mainit Pa! page (`/demo/mainit-pa`) is the reference, so every planted Figma defect shows up as a measured difference. A Figma-only lint mode stays future work. *If wrong:* the lint mode is a separate add-on of about 3–4h; nothing built here is wasted.
2. **"No false positives" means 0 top-level findings outside the bug nodes.** This tightens the design's ≤ 2. Step 3's narrower width (`1:611`, not in BUGS.md) counts as a valid extra catch, not a false positive, as decided during design. Extra findings on a bug's own node count as part of that bug.
3. **Knock-on suppression folds only `size` findings into an ancestor's finding.** Folding every category would have hidden bug #5 (badge position) under the step-3 width finding.
4. **Work happens on branch `feat/qa-tool`**, not `main`. It's merged only when everything passes.
5. **Template explanations move to milestone 7** so the pipeline works before Claude is wired in (milestone 8).
6. **Font checks use loaded FontFaces, not `document.fonts.check('Fraunces')`**, because `next/font` renames families.
7. **Deployment:** the app is prepared for Vercel, but publishing needs your Vercel account. Publishing is a public, outward-facing step, so I left that one command for you (see the README). Deployed from the Vercel dashboard on 2026-11-28; live at https://qa-your-figma-design.vercel.app.
8. **FILL widths that disagree with their siblings count as hand-set.** In Figma, FILL siblings in an auto-layout row share the free space equally. Step 3 (`1:611`) is marked FILL but is 368px wide, while its siblings are 432px, which only happens when its width was overridden by hand. The normaliser treats a FILL child that differs from a clear majority of 3+ FILL siblings as fixed size. This lets the tool report step 3's width and fold its knock-on text widths under it, while the honest FILL steps (1 and 2) stay unchecked. *If wrong:* designs that set min/max widths on FILL children could produce an extra size finding.
9. **Bug #7 produces two findings on its node** (truncation, plus width 84 → 106). Both describe the same defect, so they aren't counted as false positives.
10. **Template explanations are the default path, not just a fallback.** The owner chose not to add an Anthropic API key, to avoid charges. The templates now explain each property in plain language with token and contrast hints, so the tool is fully useful without Claude. *If wrong:* adding `ANTHROPIC_API_KEY` switches explanations to Claude with no code change.
