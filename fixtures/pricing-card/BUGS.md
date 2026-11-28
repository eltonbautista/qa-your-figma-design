# Practice pricing card: planted bugs

A second, smaller example for practising the tool. The Figma frame **Practice / Pricing card** (node `5:65`, next to the Mainit Pa! frame in the same file) is correct. The page at `/demo/pricing-card` was built from it, and then four realistic developer mistakes were added to its CSS:

| # | Layer | What's wrong on the page | Design | Page |
|---|---|---|---|---|
| 1 | Button/Subscribe | Background hard-coded to Ube/600 instead of the Ube/700 token | `#5A2A86` | `#6B3A99` |
| 2 | Card | Gap between card items | 16px | 12px |
| 3 | Price | Font weight | 600 (semibold) | 700 (bold) |
| 4 | Button/Subscribe | Corner radius | 12px | 8px |

Done means the tool reports all 4, and nothing else. `tests/e2e/practice-key.spec.ts` checks this.

Try it before reading this file: run the tool, read the findings, then compare them with the table.
