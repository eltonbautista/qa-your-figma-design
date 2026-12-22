# Public launch: design changes and plan

Date: 2026-12-22. Amends the [2026-12-10 public-runs design](../specs/2026-12-10-public-runs-design.md) and replaces its plan.
Requested by the owner: "users are able to upload or paste a whole Figma file, or Figma frames, and have it be compared to their website, which will be a link pasted in", with as little owner intervention as possible.

## Done means

On a public Vercel deployment with **no environment variables, database or paid service**, a stranger can:

1. Press one button and watch a real check run on the demo page.
2. Bring their own design in any of these ways:
   - paste a link to a **whole Figma file** (pick frames from a list) or to one frame, with their own token
   - upload frames exported from Figma as **SVG** (measured) and/or **PNG** (visual only), or paste SVG code, with no token
3. Paste their website link, get findings, and check again after fixing without importing the design again.
4. Save the report as one file they can send to someone.

## What changes from the December design

| December design | Now | Why |
|---|---|---|
| Results in Vercel Blob, 14-day links, cleanup cron | Nothing is stored. The result is streamed to the browser, and shared as a downloaded HTML report | No account setup, no expiry job, no stored designs to protect. Cost: no hosted share link |
| Upstash Redis required, fail closed | In-memory limits always on. Upstash used only if its variables exist, and then it fails closed | Must work without owner setup. Cost: in-memory limits are per instance, so they are best effort |
| One `/api/run` that takes the token | `/api/figma` (token, returns the design) and `/api/check` (no token, opens the page) | The token reaches one small route. Checking again needs no Figma calls |
| Token is the only way in | SVG/PNG upload and pasted SVG too | View seats get up to 20 Figma API calls a month. Exporting is free and needs no token |
| One frame per run | Several frames, each with its own page link, checked one after another | "Whole file". Frame width sets the viewport, so a mobile frame checks the mobile layout |
| `QA_RUN_MODE` must be set | On by default, `QA_RUN_MODE=off` is the kill switch | Deployable with no variables |

Kept: serverless Chromium in a Vercel function, the address-checking proxy, bundled fonts, template explanations only, tolerances unchanged, saved examples independent of live runs.

## Not doing
- **Reading `.fig` files.** The format is undocumented and has no rendered image. An upload is recognised and answered with export steps.
- Sign in with Figma (needs Figma's review of a public OAuth app).
- Pages on localhost or behind a login on the hosted site. Running the repo locally allows localhost.

## Tasks (each: tests, build-log entry, commit, push; security review every 5 commits)
1. Pipeline split: design source, capture, compare. CLI keeps working.
2. Guard proxy and URL checks.
3. Capture limits and serverless launcher.
4. `/api/check` with streamed progress, rate limits. `/api/figma` with file listing and batch frame import.
5. SVG and PNG import.
6. The checker UI: design step, page step, results, check again, report download.
7. Home page, docs, deployment settings, release checks.

## Parked for the owner
Kept in [docs/OWNER-TODO.md](../../OWNER-TODO.md).
