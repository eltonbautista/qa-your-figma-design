# Case study: a Figma-to-code QA tool

## The problem and who it's for

When a page is built from a Figma design, small differences creep in: a gap that's 23px instead of 24, a purple one shade off the brand token, a title a pixel too small. Reviewers catch some by eye, and many slip through. I wanted a tool that takes a Figma frame link and a page URL and tells a front-end developer, in plain English, exactly what differs and by how much.

It's a portfolio project, so it has two audiences. Developers would run it locally. Hiring managers and engineers look at a [hosted demo](https://qa-your-figma-design.vercel.app) with saved results and read the repo. Nobody runs new comparisons on the hosted site.

## Architecture

The tool compares exact values, not pictures. It reads the Figma node tree through the REST API and the page's computed styles through Playwright, pairs each design layer with the element that renders it, and compares the two with small tolerances. A pixel diff provides the visual heatmap. Claude only writes the explanations, for findings the code already measured.

```mermaid
flowchart LR
  F[Figma frame URL] --> A[Figma REST API<br/>node tree + PNG]
  A --> N[Normalise<br/>flat DesignElement list + tokens]
  P[Page URL] --> C[Playwright capture<br/>screenshot + computed styles]
  N --> PR[Pair layers ↔ elements<br/>text first, containers via children]
  C --> PR
  PR --> R[Compare rules<br/>colour · type · spacing · position · size · radius · text]
  R --> S[Knock-on suppression]
  A --> D[Pixel diff<br/>pixelmatch]
  C --> D
  S --> E[Explain<br/>Claude, constrained to measured IDs<br/>template fallback]
  E --> W[result.json + figma/page/diff PNGs]
  D --> W
  W --> V[Static Next.js viewer<br/>slider · overlay · diff · findings]
```

One function, `runQa`, runs this pipeline. The CLI (`npm run qa`) calls it. In December 2026 I opened the tool to the public: the website now runs the same comparison for anyone, in two steps (`/api/figma` imports, `/api/check` compares), and stores nothing. See [Public launch](#public-launch).

## Key decisions and trade-offs

- **Structured comparison over vision.** I considered sending both screenshots to Claude and asking what differs. It's faster to build, but it would likely miss 1px and one-shade differences, give different answers on each run, and can't be tested properly. Measuring values made the tool deterministic and testable against an answer key. The cost: I had to solve pairing design layers to DOM elements, which turned out to be the most interesting part.
- **A planted-bug demo I control.** I built a fictional bakery landing page in Figma with 7 known defects and an answer key, then built the clean version of the page myself. "It found 7 of 7 and nothing else" is a stronger claim than "here's some output on a random site".
- **Pairing anchored on text.** DOM structure and Figma layer trees don't line up, but the words do. Text layers pair first, with repeated labels going to the nearest box. Containers then pair as the lowest common ancestor of their children's elements, choosing by box distance.
- **Each rule scoped to where it means something.** Size is only checked on layers Figma marks fixed. Position only inside frames without auto layout. Gaps only in packed rows. Every scope exists to stop a whole class of false positives. For example, text that sizes itself measures slightly differently in Figma and Chrome.
- **Exact colour and font matching.** Bug #1 differs by one unit per RGB channel, so any colour tolerance would hide it.
- **Knock-on suppression folds only size findings.** One root cause (a narrower step card) shouldn't produce a list of symptoms. But folding every category would have hidden a real bug (a misaligned badge) under its parent.
- **Neutral wording.** The tool reports "design: 23px, page: 24px" and doesn't decide which side is wrong. Tokens give a hint: "the page matches Ube/700; the design is one shade off".
- **Templates first, Claude optional.** I chose not to pay for API calls, so I made the built-in templates good enough to be the default. Each finding gets a sentence that names the layer, rounds the numbers, says which side matches a design token exactly, flags contrast below WCAG AA, and points out when only one value is on the 4px spacing scale. The code already knows all of this, so an LLM would mostly be restating it.
- **A second example with the bugs on the other side.** Mainit Pa! has its mistakes in Figma. I added a small pricing card whose Figma frame is correct and whose page has four mistakes, which is the more common real case. I built the page clean first and confirmed 0 findings, then planted the bugs.
- **Read-only hosted demo.** Letting visitors run comparisons would need a Playwright-capable server, shared keys and abuse protection. Saved results show the same capability at no cost or risk.
- **Trade-offs I accepted:** desktop only (one viewport), elements without text often stay unpaired, and the "hand-sized fill" heuristic (DECISIONS.md #8) ignores min/max widths. These are written up as limitations.

## How I used AI

I built this with Claude Code, and I used it in a structured way rather than just asking for code.

- **Skills and plugins.** A brainstorming skill made me settle what I wanted before anything was built: who the demo is for, which comparison approach, and how bugs that only exist in Figma fit in. A plan-writing skill turned the approved design into 11 tasks with exact interfaces and tests. A subagent-driven workflow then built each task with a fresh implementer agent and a separate reviewer agent, and a final whole-branch review ran on the most capable model. The Figma MCP was used early to explore the design file. The `claude-api` skill guided the Claude integration.
- **The plan.** It's committed in `docs/superpowers/`: the design doc, the plan, and the decisions log. Before building started, a "builder check" agent read the design as if it had to plan from it alone. It found that one planted bug would produce a cascade of extra findings, which led to the knock-on suppression rules.
- **What I changed or rejected:**
  - I rejected the vision-only approach.
  - I narrowed scope to design-vs-page and left Figma-only lint (detached styles, layer names) as future work.
  - I kept API keys out of the chat entirely: they live only in a gitignored `.env.local` that I created myself.
  - When I later gave a brief to "just point the tool at a Figma frame", I recorded in DECISIONS.md how that was reconciled with the approved design instead of silently changing direction.
  - I chose not to add an Anthropic API key, to avoid charges, and had the templates improved instead of hand-editing one example's explanations.
  - I accepted one heuristic an implementer proposed (treat a mismatched "fill" sibling as hand-sized) after checking the reasoning against the data, and recorded it with its risk.
- **How I verified the work:**
  - Most tasks had a test written to fail first. In one task (the pipeline) the test and code were written together, and a reviewer confirmed afterwards that the tests would have failed without the implementation. Every task had an independent reviewer that read the diff, and fix rounds when needed. Review caught a real crash: the page-capture code broke when run from the CLI because of a bundler helper.
  - The final review found a case where a fixed-height root frame would swallow other findings. It was fixed with a regression test.
  - The answer key was written before the tool existed, and the acceptance test runs the whole pipeline against the real rendered page.
  - The second example found a bug the first couldn't. The tool paired the outer frame with the page's `<body>`, because the tool sizes the browser window to the frame and `<body>` fills the window, so its box always matches. That produced a false "background colour differs" finding. I wrote a failing unit test, then a general rule: `<body>` and `<html>` are only used as a last resort.

## Testing and QA approach

- **Unit tests (Vitest):** URL parsing, Figma normalisation, the DOM collector helpers, pairing, every comparison rule, contrast maths, suppression, pixel diff sizing, Claude output validation (unknown IDs dropped, failures fall back), and the run route's guards. They run on recorded fixtures, so they're offline and need no keys.
- **Browser tests (Playwright):** the clean demo page renders the corrected values, capture reads styles correctly, the viewer's slider/overlay/diff/highlight work, and two **answer-key tests** run the full pipeline against the served pages with recorded Figma data: Mainit Pa! (7 bugs) and the pricing card (4 bugs).
- **Recorded fixtures:** the real Figma API response was recorded once and committed, with a check that the token wasn't in it.
- **Manual checks:** looking at the viewer in light, dark and mobile widths, and reading the findings against BUGS.md.

## Results

- **7 of 7 planted bugs found, 0 false positives**, as defined in the plan. Ten top-level findings in total: the 7 bugs, a second finding on bug #7's node (its width), and step 3's narrower width, which wasn't in the answer key but is a real difference.
- On the practice pricing card: **4 of 4 found, 0 false positives.**
- 93 unit tests and 20 browser tests, all passing.
- Plain-language explanations with no API key, for example: *"The space between items in 'Cards' is 23px in the design and 24px on the page. 24px is on the 4px spacing scale and 23px isn't, so 23px is more likely the mistake."*
- A static results viewer with slider, overlay and diff modes, grouped findings, token hints and contrast notes, deployed at https://qa-your-figma-design.vercel.app. At first the live site only showed saved results; see [Public launch](#public-launch) for what changed.

## Limitations

- One desktop viewport per run. No responsive comparison.
- Pairing relies on text. Decorative elements without text are usually unpaired and only covered by the pixel diff.
- It compares design to page. It doesn't lint the Figma file itself (detached styles, layer names, missing auto layout).
- The "hand-sized fill" heuristic doesn't account for min/max widths or wrapping rows.
- The saved examples use template explanations. I chose not to pay for API calls, so the Claude path is unit-tested with a mock but hasn't run live. A fresh live Figma run was also blocked because Figma's API rate-limited the token, so the practice card's Figma data was exported through the Figma MCP in the API's format. It can be re-recorded with one command once the limit clears.

## What I'd build next

1. A Figma lint mode for the Figma-only problems (detached styles and components, off-scale spacing, layer hygiene).
2. Multiple breakpoints: a mobile frame paired with a mobile viewport.
3. Vision on unexplained regions: send Claude only the crops where the pixel diff shows changes no measured finding explains.
4. Better pairing for non-text elements (images, icons, dividers) using geometry and role.
5. A GitHub Action that comments findings on pull requests.

## Interview prep: the 10 most likely questions

1. **Why compare values instead of screenshots?**
   Screenshots tell you *where* something differs, not *what*. Values give "gap 23 vs 24", are deterministic, and can be tested against an answer key. I still use a pixel diff for the visual overview and for illustrations the rules skip.
2. **What was the hardest part?**
   Pairing. Figma's layer tree and the DOM don't match. I anchor on text, assign repeated labels by nearest box using a global closest-first greedy, then pair containers as the lowest common ancestor of their children's elements.
3. **How did you get zero false positives without overfitting?**
   No rule mentions a demo layer, and a reviewer grepped to confirm it. Each rule is scoped by layout semantics (fixed vs hug vs fill, auto layout vs absolute, packed vs space-between) so it applies to any design. A "knock-on" rule groups symptoms under their cause. To check, I added a second, differently shaped design with the bugs in the page instead of in Figma. It found 4 of 4 with 0 false positives, after I fixed one real pairing bug that the first demo couldn't trigger.
4. **How do you stop the LLM from hallucinating defects?**
   It never decides what's wrong. Code measures and assigns IDs, and Claude only writes text for those IDs via a JSON schema. Unknown IDs are dropped, measured values can't be overwritten, and any failure falls back to templates.
5. **How do you know the tool works?**
   An answer key written before the tool existed, and an end-to-end test that runs the real pipeline against a real rendered page with real recorded Figma data and checks 7/7 found and 0 false. Every task also had an independent code review.
6. **Why not let visitors run their own comparisons?**
   It would need a Playwright-capable server, shared API keys and abuse protection. Static saved results show the capability without the cost or the risk, and the full tool runs locally.
7. **How did you handle secrets?**
   Tokens live only in a gitignored `.env.local` I created, loaded by dotenv inside scripts. Nothing prints them, errors show only HTTP status, and a leak check ran on the recorded fixture. Even during the build, keys were never pasted into chat.
8. **What did code review catch?**
   A crash that only appeared from the CLI (a bundler-injected `__name` helper inside a function serialised into the browser), a case where a fixed-height root frame would swallow other findings, and an answer-key test that could have passed vacuously. Each got a regression test.
9. **What are the main limitations?**
   Desktop only, text-anchored pairing, design-vs-page only, one heuristic that ignores min/max widths, and the Claude path hasn't run live, because I chose not to pay for API calls. The templates cover it.
10. **How did you use AI, and what did you decide yourself?**
    I used a brainstorm → design → plan → build-with-review workflow. I decided the audience, the comparison approach, the scope (no Figma lint), the demo strategy and how secrets were handled. I reviewed rulings the agents made and recorded them in DECISIONS.md. The agents wrote most of the code. Tests, reviews and the answer key are how I verified it.

## Public launch

The first version only I could run. To let anyone use it, three things had to change.

**Getting a design in without friction.** A Figma token is a lot to ask of someone who wants to try a tool, and view-only seats get up to 20 API calls a month. So I added a second way in: a frame exported as SVG. It keeps text, fonts, colours and positions but loses auto layout, so I work out parents from geometry. On the original answer key it shows all 7 planted bugs. On a second design it wasn't built against, it shows 3 of 4, because Figma leaves font weight out of the file.

**Opening strangers' links safely.** A server that opens any address can be pointed at internal ones. All browser traffic goes through a proxy that looks up each address, refuses private ones, and connects to exactly the address it checked.

**Never claiming a pass that wasn't earned.** If the tool matched nothing, it used to report no differences. Now every result says how much of the design was found, and under half it says the page doesn't look like the same screen.

I first planned a database and file storage for shareable links. Streaming the result straight to the browser made both unnecessary, at the cost of a hosted link.

How I used AI here: Claude Code built it from my brief, using the plan I had written earlier. A separate agent acted as technical project manager and reviewed the plan before the build, and another reviewed the security of the finished code. The answer keys decided whether each change to the comparison rules was safe.
