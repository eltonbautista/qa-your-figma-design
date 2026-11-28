# Mainit Pa! — Planted Bug Answer Key

**Keep this file out of the demo.** It lists the 7 defects planted in the generated Figma file.
Everything else in the file is meant to be clean: every fill, stroke and text uses a style, spacing stays on a 4/8 scale (8, 12, 16, 24, 32, 48, 64, 80, 96), corner radii are 12 / 20 / 999, and all text passes WCAG AA except bug #6.

| # | Where (layer path) | Planted defect | Expected | Category |
|---|---|---|---|---|
| 1 | `Desktop / 1440 › Hero › Hero Copy › CTAs › Button/Primary` (instance) | Fill is a hard-coded `#5B2A87`, not linked to a style. It is one step off the `Ube/700` token. | Fill uses the `Ube/700` style (`#5A2A86`) | Detached color / near-miss token |
| 2 | `Desktop / 1440 › Today's Bake › Cards` | Auto-layout gap is **23px** | **24px**, as in `Steps` and the spacing scale | Off-scale spacing |
| 3 | `…› Cards › ProductCard (2nd) › Content › Title` ("Ube Cheese Pandesal") | Text style detached, set by hand to **21px Bold** | `Heading/H3`, 22px SemiBold, as in the other two cards | Typography drift / detached text style |
| 4 | `…› Cards › ProductCard (3rd)` ("Ensaymada") | Detached from the `ProductCard` component (now a plain frame). Corner radius drifted to **12** | Live instance of `ProductCard`, radius **20** | Detached component / inconsistent radius |
| 5 | `Desktop / 1440 › How It Works › Steps › Frame 47` (step 3) | No auto layout, hand-placed children with generic names (`Frame 47`, `Frame 12`). Badge sits at x 34 / y 35 | Auto layout like Step 1 and Step 2 (32px padding), badge at 32 / 32, meaningful layer names | Misalignment / no auto layout / layer hygiene |
| 6 | `Desktop / 1440 › Footer › Legal` | Text color `Supot/300` (#D2B48C) on `Cream/50` (#FBF4E6) gives a contrast ratio of **≈1.8:1** | At least 4.5:1, e.g. `Ink/600` (≈6.0:1) | Accessibility / contrast |
| 7 | `Desktop / 1440 › Nav › Links › Delivery areas` | Text box has a fixed width (84px), auto-resize is off and truncation is on, so it shows **"Delivery a…"** | Hug-width text (auto-resize: width) | Fixed-size text / truncation |

## Suggested demo flow
1. Run the QA tool against the frame `Desktop / 1440`.
2. Show it catching #1–#7, ideally grouped by category.
3. For credibility, fix one bug live (relink #1 to `Ube/700`, or set #2's gap to 24) and re-run to show it clear.

## Notes
- The illustrations (paper bag, sun, rolls) are hand-positioned vector shapes inside `Hero Illustration` and the `Art/*` frames. That is normal for artwork. If your tool flags missing auto layout, you may want it to ignore illustration frames.
- Fonts: the design uses **Fraunces** (display) and **Bricolage Grotesque** (body), both Google Fonts available in Figma. If either is missing, the generator falls back to DM Serif Display / Work Sans / Inter.
