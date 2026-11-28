# Decisions

Calls made while building without check-ins. The newest go at the bottom.

1. **"Point the tool at a Figma frame" still compares against a page.** The approved design (Approach A) measures design-vs-page. The repo's clean Mainit Pa! page (`/demo/mainit-pa`) is the reference, so every planted Figma defect shows up as a measured difference. A Figma-only lint mode stays future work. *If wrong:* the lint mode is a separate add-on of about 3–4h; nothing built here is wasted.
2. **"No false positives" means 0 top-level findings outside the bug nodes.** This tightens the design's ≤ 2. Step 3's narrower width (`1:611`, not in BUGS.md) counts as a valid extra catch, not a false positive, as decided during design. Extra findings on a bug's own node count as part of that bug.
3. **Knock-on suppression folds only `size` findings into an ancestor's finding.** Folding every category would have hidden bug #5 (badge position) under the step-3 width finding.
4. **Work happens on branch `feat/qa-tool`**, not `main`. It's merged only when everything passes.
5. **Template explanations move to milestone 7** so the pipeline works before Claude is wired in (milestone 8).
6. **Font checks use loaded FontFaces, not `document.fonts.check('Fraunces')`**, because `next/font` renames families.
7. **Deployment:** the app is prepared for Vercel, but publishing needs your Vercel account. Publishing is a public, outward-facing step, so I left that one command for you (see the README).
