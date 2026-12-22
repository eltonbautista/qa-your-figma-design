# Public runs on the hosted site — Design

Date: 2026-12-10
Status: draft, awaiting approval
Builds on: [2026-11-28-figma-to-code-qa-design.md](2026-11-28-figma-to-code-qa-design.md)

## Intent

Today the hosted site at qa-your-figma-design.vercel.app only shows saved results. Nobody can run a comparison there. That was a deliberate call in the first design (no Playwright on the host, no shared keys, no abuse risk). This design reverses it, for two audiences:

- **Recruiters and engineers reviewing my portfolio.** They should be able to press one button and watch the tool run for real against the Mainit Pa! demo, with no account, no token and no setup. Seeing it run live is stronger evidence than a saved result.
- **Public users.** Anyone with a Figma frame and a deployed, publicly reachable page should be able to run their own comparison on the hosted site and get a result link they can share.

It must cost me $0 to host, and public use must never be able to take the recruiter demo offline.

**Public URLs first.** A server can only reach pages that are deployed publicly. Pages on a developer's own machine (`localhost`) or behind a login are out of scope for this design. A local `npx` command or a browser extension can cover those later.

## Goals

- A **"Run it live"** button for the Mainit Pa! demo that runs the real pipeline on the hosted site: real Chromium page capture of `/demo/mainit-pa`, recorded Figma data, real comparison, a fresh result page. No sign-in, no Figma calls. It should find the same 7 bugs as the saved example.
- A **public run form** on the hosted site: Figma frame URL, public page URL, the user's own Figma personal access token, optional ignore list. It produces a stored result at an unlisted link.
- **Re-run** from any stored result: capture the page again and compare it with the same Figma data, so a user can fix their page and check again without spending Figma API calls or pasting their token again.
- **$0 hosting** on Vercel Hobby. Hard caps keep usage well below every Hobby allowance.
- **Safe to expose:** the server never fetches private or internal addresses, never stores or logs a user's Figma token, and stored results expire.
- Saved examples (`/results/[slug]`) keep working exactly as now, even if live runs are paused.
- Every plan task produces a `docs/build-log.md` entry (see `CLAUDE.md`).

## Non-goals

- Pages on `localhost`, private networks or behind a login (later: `npx` command or browser extension).
- "Sign in with Figma" (OAuth). Figma only lets outside users authorise a **public** OAuth app after Figma reviews it. It is phase 2, outlined below so phase 1 doesn't block it, but not built here.
- Accounts, run history across visits, a public list of other people's runs.
- Claude-written explanations on hosted runs. Hosted runs use the template explanations (no API cost). Local runs with `ANTHROPIC_API_KEY` keep the Claude path.
- Deleting a run before it expires (nice to have, left out to keep scope down; expiry covers privacy).
- Mobile/breakpoints, Figma lint, a Figma plugin, any paid plan.

## Anti-goals (would make this a failure even if it technically works)

- **A surprise bill.** Nothing in this design may need a paid plan or a card on file.
- **The recruiter demo going down** because public users used up a Vercel allowance. (On Hobby, Vercel pauses the whole account when an allowance is exceeded, and it doesn't resume by itself.)
- **Leaking a user's Figma token**: in storage, logs, error messages, result files or URLs.
- **The server fetching internal addresses** because a user typed one (SSRF).
- **Other people's results being discoverable.** Result links must be unguessable and not listed anywhere.
- Hosted runs giving different findings from local runs on the same inputs.

## Constraints

Checked against the providers' docs on 2026-12-10. Re-check numbers that drive caps before launch.

**Vercel Hobby (free)** — [limits](https://vercel.com/docs/limits), [fair use](https://vercel.com/docs/limits/fair-use-guidelines), [function limitations](https://vercel.com/docs/functions/limitations)
- Functions: max duration 300 s, 2 GB memory / 1 vCPU, 250 MB uncompressed bundle.
- Included per month: 4 hours Active CPU, 360 GB-hours provisioned memory, 1,000,000 invocations, 100 GB data transfer, 10 GB origin transfer.
- Going over is not billed. Vercel "can pause a Hobby team that exceeds its included usage limits", usually for 30 days, and a paused team doesn't resume on its own.
- Hobby is for personal, non-commercial use (per third-party summaries of Vercel's terms). A free portfolio tool fits.
- Cron jobs on Hobby: up to 100 per project, at most once per day, with ±59 min timing.

**Vercel Blob (Hobby)** — [usage and pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing)
- Included per month: 1 GB storage, 10,000 simple operations, **2,000 advanced operations**, 10 GB data transfer.
- Uploads, copies and lists are advanced operations. Deletes are free. Reading a public blob by URL is only an operation on a cache miss.
- Going over blocks Blob for 30 days. It is not billed.
- **2,000 advanced operations is the tightest storage limit.** At 4–5 uploads per run, that is 400–500 runs a month.

**Upstash Redis free tier** (via the Vercel Marketplace) — [pricing](https://upstash.com/docs/redis/overall/pricing)
- 500,000 commands a month, about 256 MB, one database. Used only for rate-limit counters.

**Figma REST API** — [rate limits](https://developers.figma.com/docs/rest-api/rate-limits), [OAuth apps](https://developers.figma.com/docs/rest-api/oauth-apps/)
- A run makes 2 calls to Tier 1 endpoints (`GET /v1/files/:key/nodes` and `GET /v1/images/:key`).
- Tier 1 limits depend on the user's seat and the plan of the file: Dev/Full seats get 10/min on Starter files (15/min Professional, 20/min Organization). View/Collab seats get "up to 20/month", and Figma says it may be lower. The same page also says a token on a Starter-plan file can be held to 6 a month. My own token hit a 429 with a 4.6-day `Retry-After` on a Starter file.
- Personal access tokens are counted per user and per plan, so **each public user spends their own allowance, never mine**.
- Personal access tokens can be created with limited scopes and an expiry. `file_content:read` is the scope for reading layers. (The builder confirms it also covers `GET /v1/images` during the spike.)
- OAuth: a draft app can't authorise anyone, a private app only works for my own team, and a public app needs Figma's review first.

**Existing code**
- [`runQa`](../../../src/lib/pipeline.ts) reads the Figma token from `process.env.FIGMA_TOKEN` and writes `result.json` and 3 PNGs to `public/examples/<slug>/`. On Vercel only `/tmp` is writable, so hosted runs can't write there.
- [`capturePage`](../../../src/lib/page/capture.ts) launches Chromium from `@playwright/test`, a dev dependency with a full browser download. That doesn't fit a Vercel function.
- [`/results/[slug]`](../../../src/app/results/[slug]/page.tsx) is built statically from `public/examples` (`dynamicParams = false`), and [`CompareView`](../../../src/components/CompareView.tsx) hard-codes image URLs as `/examples/<slug>/<name>.png`.
- [`/api/run`](../../../src/app/api/run/route.ts) already validates input and blocks cross-origin POSTs. It is switched off unless `QA_ALLOW_RUNS=true`.
- Measured sizes for the Mainit Pa! frame (1440×2570): the 3 PNGs total about 1 MB, `result.json` is 13 KB, and the raw Figma nodes JSON is 844 KB (much smaller gzipped).

## Approaches considered

**Where the comparison runs**

1. **Vercel functions in the same Next.js app (chosen).** `playwright-core` with a slimmed-down Chromium build made for serverless (`@sparticuz/chromium` or `-min`), inside the existing `/api/run` route. $0, one deploy, no second service. Risk: people report Playwright breaking on Vercel after the switch to Fluid compute ([thread](https://community.vercel.com/t/enabling-fluid-compute-broke-playwright-scraping/8840)). **A throwaway spike settles this before anything else is built** (task 0 below).
2. **A separate runner container** (Render, Fly.io, Railway) that the Vercel app calls. Chromium works reliably in a normal container, but it either costs a few dollars a month or sleeps on free tiers (30–60 s cold starts), and it's a second deploy with its own secret. **This is the fallback if the spike fails.** The design keeps capture behind one function so swapping it in only changes that function and a URL.
3. **In the visitor's browser** (Chrome extension). No server cost, and it can see `localhost` and logged-in pages. But recruiters would have to install an extension, and it doesn't fit "public URLs first on the hosted site". Kept for later.

**How public users give Figma access**

1. **Paste a personal access token (chosen for phase 1).** It works today with no Figma review. The token is used for one request and never stored. Users can scope it to read-only and give it a short expiry.
2. **Sign in with Figma (OAuth, phase 2).** Nicer and more trusted, but it needs a public OAuth app approved by Figma, and the review time isn't stated. Phase 1 is shaped so OAuth slots in later (see Phase 2).
3. **A Figma plugin that exports the frame.** Figma's plugin API can export a node as `JSON_REST_V1`, the same JSON the REST API returns, so the existing normaliser would work unchanged, and the API rate limits don't apply. But it means building and publishing a plugin. Later.

**Where results live**

1. **Vercel Blob for stored runs, Upstash Redis for rate-limit counters (chosen).** Both have free tiers and connect through the Vercel dashboard.
2. Redis for everything (with automatic expiry). Simpler expiry, but serving MB-sized PNGs through a function costs CPU and invocations, and the free database is only about 256 MB.
3. No storage: return the result inline and show it without a link. Then there's no sharing and no re-run. Rejected.

## How it works

```
                      ┌─ Run it live (demo) ──► recorded Figma fixture ─┐
Home / result page ───┤                                                  ├─► /api/run ─► guard + caps ─► runQa ─► Blob: runs/<id>/…
                      └─ Your page (form) ──► Figma REST (user's token) ─┘        ▲                          │
                                                                                   │                          ▼
                                              Re-run (stored Figma data) ──────────┘              /r/<id> result viewer
```

### 1. Run modes

All three go through `/api/run` and the same `runQa` pipeline. They differ only in where the Figma data comes from.

| Mode | Figma data | Page URL | Token needed |
|---|---|---|---|
| **Demo** | Recorded fixture `fixtures/mainit-pa` (bundled with the function) | This deployment's own `/demo/mainit-pa` (fixed, not user-supplied) | No |
| **Own page** | Figma REST, with the token from the form | User-supplied, must be public | Yes (from the form) |
| **Re-run** | The Figma data stored with an earlier run | The earlier run's page URL (fixed, re-checked by the guard) | No |

The demo uses the same ignore list as the saved example (`Hero Illustration,Art/*,Banig Divider,Sun Mark`) and should produce the same 7 bugs and 0 false positives.

### 2. Modes and switches (my call)

Replace the single `QA_ALLOW_RUNS` flag with `QA_RUN_MODE`:

- **`off`** (default): as today. `/api/run` returns 403 and the UI hides run buttons.
- **`local`**: today's local behaviour. Token from `FIGMA_TOKEN`, results written to `public/examples/<slug>/`, any URL allowed (including `localhost`), no caps.
- **`public`**: the hosted behaviour in this design. Token from the form, results to Blob, URL guard on, caps on, template explanations only.

The CLI (`npm run qa`) is unchanged and keeps writing to `public/examples`.

### 3. Pipeline changes

- `runQa` stops reading `process.env` and stops writing files. It takes the Figma source (raw nodes JSON + PNG, or a token to fetch them with) and returns `{ result, images: { figma, page, diff }, figmaRaw }`. The caller stores them: the CLI and `local` mode write to `public/examples`, and `public` mode uploads to Blob.
- `capturePage` takes a browser launcher. `local` mode and tests keep `@playwright/test`'s Chromium, and `public` mode uses `playwright-core` with the serverless Chromium build. It also takes an optional request guard (section 5) and limits:
  - navigation timeout 30 s
  - if network idle doesn't arrive within 10 s, continue after the `load` event plus a short settle (pages with analytics polling never reach network idle)
  - full-page screenshot height capped (for example 10,000 px)
  - downloads off, dialogs dismissed
- Explanations: `public` mode always passes the template explainer.
- Total run budget about 60 s; the route's `maxDuration` is set above that (for example 120 s), well under Hobby's 300 s.

### 4. Storage (Blob)

- Each run gets a random, unguessable ID (at least 128 bits, URL-safe, for example 22 base64url characters). It replaces the user-chosen slug in `public` mode. `QaResult.slug` holds the ID.
- Files under `runs/<id>/`, by mode:
  - **Own-page run:** 5 uploads (advanced operations): `result.json`, `figma.png`, `page.png`, `diff.png`, and the Figma source for re-runs (`figma.json.gz`, the raw nodes JSON gzipped). The raw JSON is stored, not the normalised elements, so a re-run can change the ignore list.
  - **Demo run:** 3 uploads: `result.json`, `page.png`, `diff.png`. Its Figma image is the static `/examples/mainit-pa-fixture/figma.png` already in the build, and its Figma source is the bundled fixture.
  - **Re-run:** 3 uploads, the same three. Its Figma image and source stay in the run it came from.
- Each stored result records the URL of each of its images, so the viewer never guesses paths.
- **A re-run expires with the run it took its Figma data from** (my call). Its page shows that earlier expiry date. This keeps "expiry covers privacy" true: nobody can keep someone's design data alive by re-running. The cron deletes a re-run when its source expires. Re-running a re-run points at the same original source.
- Blobs are public-read at unguessable paths, so the viewer can load images straight from the Blob CDN with no function call.
- **Expiry: 14 days.** A daily Vercel cron job deletes `runs/<id>/` folders older than 14 days (deletes are free; the listing costs a few advanced operations a day). The run form and result page say "Results are deleted after 14 days. Anyone with the link can view this result."
- Capacity check: about 1–2 MB per run (a 1440×2570 frame), so 14 days of runs at the cap below stays well under 1 GB.

### 5. Safety

**URL guard (SSRF).** In `public` mode, before capture and for every request the browser makes:

- Only `http:` and `https:`, only ports 80 and 443, no username or password in the URL.
- Resolve the hostname, and refuse if any resolved address is not public unicast. That excludes:
  - loopback, private ranges (10/8, 172.16/12, 192.168/16), link-local (169.254/16, including cloud metadata addresses), CGNAT (100.64/10)
  - "this network" (0/8), multicast and reserved ranges
  - IPv6 loopback, ULA (fc00::/7), link-local (fe80::/10)
  - IPv4-mapped IPv6 forms of all of the above
- Catch the odd spellings of IP addresses (decimal `2130706433`, octal, hex, short forms) by checking the resolved address, never the string.
- Inside Chromium, `page.route('**/*')` applies the same check to every request, including redirects and subresources, and aborts any that fail. `data:` and `blob:` are allowed. WebSockets aren't intercepted by `page.route`; accepted risk.
- **Residual risk:** DNS rebinding between our lookup and Chromium's own lookup. Accepted for phase 1 and noted in the README. It is reduced by the function's isolated environment, and the builder may pin the main host with Chromium's `--host-resolver-rules`.

**Token handling.**
- The token field is `type="password"` with autocomplete off.
- It is sent only in the JSON body of the POST and used for the two Figma calls, then dropped.
- It is never written to Blob, Redis, logs, results, URLs or error messages.
- Figma errors are mapped to plain messages without echoing the request:
  - 403: "this token can't read that file"
  - 404: "frame not found"
  - 429: "your Figma API allowance is used up. Figma says try again in about N days", from `Retry-After`
- The form explains how to create a token: Figma → Settings → Security → Generate new token, scope "File content: read-only", the shortest expiry. It also says the token goes to this server for one request and isn't stored.

**Input limits.**
- The Figma URL must parse with the existing `parseFigmaUrl`.
- Ignore list at most 50 entries of 100 characters.
- Refuse frames larger than a set size (for example 4,000 px wide or 12,000 px tall) before launching Chromium.
- The Figma image download is size-capped.

**Origin checks.** Keep the existing same-origin and JSON content-type checks on `/api/run`.

### 6. Caps (protecting the free allowances)

Counters live in Upstash Redis. Caps stay at no more than half of each free allowance.

**The demo has its own reserved budget** (my call, from the intent: public use must never take the demo offline). Public runs can never use the demo's share.

Global caps count **Blob uploads**, not runs, because the uploads per run differ by mode (5, 3 or 3) and 2,000 advanced operations is the tightest known limit:

| Budget | Monthly | Daily (monthly ÷ 15) | What that buys |
|---|---|---|---|
| Whole site | 1,000 uploads (half of 2,000), minus about 60 for the cron's daily listing | — | — |
| **Demo (reserved)** | 300 uploads | 20 uploads | about 100 demo runs a month, 6 a day |
| **Public (own page + re-run)** | 640 uploads | 42 uploads | about 128 own-page runs a month, 8 a day, or more re-runs |

- **CPU check:** once the spike has measured Active CPU seconds per run, check that the most runs these budgets allow use no more than half of Hobby's 4 hours (7,200 CPU-seconds). If they would use more, scale both budgets down by the same factor.
- **Per IP:** demo 3 per hour. Own-page and re-run together 3 per hour and 6 per day, well under the public daily budget. The builder may tune these, keeping each per-IP daily limit below its budget's daily cap.
- Counters reset on the calendar day and month (UTC).
- When a cap is hit, the run is refused before Chromium launches, with a clear message. When the demo budget is used up, the demo button says "Live runs are paused for today. Here's the saved result." and links to `/results/mainit-pa-fixture`.
- If Redis is unreachable, **refuse the run** (fail closed). An outage must not remove the caps.

Because saved examples are static files in the build, they keep working even if Blob, Redis or the run function is unavailable.

### 7. Pages

**Home (`/`).** Two entry points above the saved comparisons:
- **"Watch it find 7 planted bugs"**: the Run it live button.
- **"Check your own page"**: a link to `/run`.

**`/run`.**
- Fields: Figma frame URL, page URL (with a note that it must be publicly reachable), Figma token (with the how-to), ignore layers.
- The 14-day expiry and "anyone with the link" notice.
- While running: a busy state with an elapsed-time counter and "usually 20–40 seconds". There is no fake step-by-step progress.
- On success, redirect to `/r/<id>`.

**`/r/[id]`.**
- A dynamic route that reads `result.json` from Blob and renders the existing `ResultsViewer` / `CompareView`, with image URLs passed in rather than hard-coded to `/examples/…`.
- Adds a **Re-run** button and the expiry date.
- `noindex` metadata so results aren't indexed.
- Unknown or expired IDs return 404.

**`/results/[slug]`.** Unchanged: static, built from `public/examples`.

**Demo result.** The saved Mainit Pa! result page also gets the Run it live button.

### 8. Phase 2: Sign in with Figma (outline only, not in this plan)

- Register a Figma OAuth app with scope `file_content:read` and this site's callback URL, then submit it for public review. I can submit it early, since review time isn't published.
- Once it's approved: the access and refresh tokens go in an encrypted, `httpOnly` cookie (no database). `/api/run` takes the token from the session when there's no token in the form.
- Keep the token field as a fallback.
- Phase 1 should keep "where the token comes from" in one small function so this is a contained change.

## Who does what

**Claude (the builder):**
- Writes the code and tests.
- Pushes a throwaway spike branch, and later the feature branch, to GitHub, so Vercel builds preview deployments automatically. No Vercel CLI login is needed.
- Writes step-by-step instructions at each point where an account step is due, and waits for it to be done.

**Me (Elton), in the Vercel dashboard and Figma:**
- Create the Blob store and add Upstash Redis from the Marketplace. Both link their own environment variables to the project.
- Set `QA_RUN_MODE` and `CRON_SECRET`.
- Turn Fluid compute off for the project if the spike needs that.
- Read the usage numbers the spike asks for: Active CPU, provisioned memory, Blob operations.
- Run the manual checks on the live site.
- Use my own Figma token (it has calls left) for the spike's scope check and the manual own-page test. I type it into the preview's form or `.env.local` myself. It is never pasted into chat.

**Other projects on the account:** when reading usage during the spike, I also note how much of each allowance other projects on the same Hobby account already use. The builder lowers the site-wide budget in section 6 by that share, so the whole account stays under half of each allowance.

## Testing

**Spike first (task 0, throwaway).** Deploy a minimal route to a Vercel preview that launches the serverless Chromium, loads `/demo/mainit-pa`, and returns timings. It answers:
- Does it work with Fluid compute on?
- What are the cold and warm durations?
- How many Active CPU seconds and how much memory does a full demo run use? (From the Vercel usage dashboard or function logs.)
- What is the bundle size?
- Does a `file_content:read` token work for `GET /v1/images`?
- Does the hosted demo run give the answer-key result (7 bugs, 0 false positives)?

**Spike pass line** (my call). Go ahead on Vercel only if all of these hold:
- Chromium launches and finishes a demo run, with Fluid compute on, or with Fluid compute turned off for this project if that's what it needs.
- A warm demo run takes 30 s or less, and a cold one 45 s or less. If the times are longer but still under 60 s, go ahead and change the UI copy to the measured times.
- One run uses 20 Active CPU seconds or less. Above that, the CPU check in section 6 cuts the budgets. Go ahead if the demo budget is still at least 2 runs a day.
- The hosted demo run passes the Mainit Pa! answer key.

If any of these fail, stop and come back to me with the measurements and the container fallback before building more. That fallback may cost money, so it's my decision.

**Parity between hosted and local runs** (my call). "Same findings" means **the same answer-key result**: both answer keys pass on hosted runs as they do locally (7/0 and 4/0). Values may differ by rendering noise within the existing tolerances.
- **Do not change comparison tolerances to make hosted runs pass.** That would change local results and the saved examples. If the hosted demo misses the answer key, that counts as a spike failure.
- **Fonts:** serverless Chromium ships with almost no system fonts. The demo uses web fonts, so it isn't affected. For users' pages, bundle metric-compatible stand-ins for the most common system fonts: Liberation Sans/Serif/Mono stand in for Arial/Helvetica, Times and Courier, plus one sans for `system-ui`. Then text wraps about as it would on a normal machine. The builder picks the exact set and loading method within the bundle limit.
- In the README, list the remaining difference: pages that rely on other system fonts can wrap text differently on the hosted site.

**Unit (Vitest), offline:**
- URL guard: every blocked range in IPv4 and IPv6, IPv4-mapped IPv6, decimal/octal/hex IP spellings, a hostname that resolves to a private address (with a stubbed resolver), wrong scheme or port, credentials in the URL.
- Rate limiter and caps against an in-memory fake of the Redis client: per-IP limits, daily/monthly global caps, reset boundaries, fail-closed when the client throws.
- Figma error mapping, including 429 with `Retry-After` in days.
- **Token never leaks:** run the route with a fake token that makes Figma calls fail, and assert the token string appears in no response body, thrown error or console output.
- Storage interface against an in-memory fake: the right files under `runs/<id>/`, and that the ID is random and well-formed.
- Expiry cleanup: deletes only folders older than 14 days.
- Route validation for each mode, including `off` and `local` keeping today's behaviour.

**Browser (Playwright):**
- A demo run end-to-end in `public` mode, but with the in-memory store and limiter swapped in (no Blob or Redis in CI), against the locally served app. Then `/r/<id>` renders with 7 bug findings and 0 false positives.
- A re-run from that result.
- A run against a URL on `localhost` is refused in `public` mode.
- The existing answer-key and viewer tests still pass unchanged.

**Manual, on the deployed site:**
- Run it live from the home page.
- Run my own frame with a scoped, short-expiry token.
- A private URL and a `169.254.169.254` URL are refused.
- Hit a per-IP cap and see the message.
- Confirm Blob and Active CPU usage in the Vercel dashboard after a known number of runs, and that the cron deleted an expired run.

## Decided by me (check these)

- **Vercel functions + serverless Chromium**, with a separate container as the fallback only if the spike fails.
- **Personal access token in the form** for phase 1. OAuth is phase 2, waiting on Figma's review.
- **Demo runs use the recorded Figma fixture**: zero Figma calls, no token. The page capture is still real.
- **Re-run uses the Figma data stored with the earlier run**, so it needs no token and no Figma calls. It also means anyone with a result link can re-run it (rate-limited like any run).
- **Stored runs expire after 14 days.** Unlisted, unguessable links, `noindex`.
- **Caps are set at no more than half of each free allowance**, counted in Blob uploads. Fail closed if the counter store is down.
- **The demo gets its own reserved budget**: 300 of the 1,000 monthly uploads. Public runs can't use it.
- **Demo runs and re-runs upload 3 files**; own-page runs upload 5.
- **Re-runs expire with the run their Figma data came from.**
- **Spike pass line**: warm demo run ≤ 30 s, cold ≤ 45 s, ≤ 20 Active CPU seconds per run, and the answer key passes on the hosted demo. If any fails, I decide on the container fallback.
- **Parity means the same answer-key result**, not identical values. Tolerances don't change for hosted runs. Metric-compatible fallback fonts are bundled.
- **Template explanations only** on the hosted site.
- **`QA_RUN_MODE` (`off` / `local` / `public`)** replaces `QA_ALLOW_RUNS`.
- **Hosted results at `/r/[id]`**, separate from the static `/results/[slug]`, so the recruiter examples never depend on Blob or Redis.
- **No user-triggered delete** in phase 1.

## Left to the builder

- `@sparticuz/chromium` vs `@sparticuz/chromium-min` (with the binary hosted elsewhere), and the version pin that matches `playwright-core`.
- Exact per-IP limits, frame-size limits and screenshot height cap, within the shapes above.
- How the client IP is read on Vercel (`x-forwarded-for` / `x-real-ip`) and how it's hashed before being used as a Redis key (no raw IPs stored).
- The rate-limit library (`@upstash/ratelimit` or hand-written counters).
- How the function finds its own production URL for demo runs (`VERCEL_PROJECT_PRODUCTION_URL` or the request host). Preview deployments may sit behind Vercel's deployment protection, so the demo capture may need to target production or have protection turned off for previews.
- The cron route's protection (Vercel's `CRON_SECRET` header check).
- Component structure, styles and copy for the new UI, keeping the current look.
- Task breakdown and order, keeping each task log-able and committable, with the spike first.
