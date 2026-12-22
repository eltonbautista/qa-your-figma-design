# For the owner

Things only you can do. Nothing here blocks the code.

## To go live

1. **Merge the pull request** from `feat/public-launch` into `main`. Vercel then deploys it to qa-your-figma-design.vercel.app.
2. **Run the smoke test on the live site** (about a minute): `npm run smoke -- https://qa-your-figma-design.vercel.app`. This is the first run on Vercel itself. CI runs the same build in AWS's Lambda image, but preview builds are behind your Vercel login, so it hasn't been tried there. If the demo check fails, set `QA_RUN_MODE=off` in Vercel while it's fixed; the rest of the site keeps working.

## Recommended in the first week

3. **Add one firewall rule** in Vercel: Firewall → Configure → New rule → rate limit `/api/check` by IP, for example 20 requests per 10 minutes. Hobby includes one such rule. The built-in limit counts per server instance, so this is the real cap. Going over Hobby's monthly allowance pauses every project on the account.
4. **Look at Vercel's usage page** after a few days of visitors (Active CPU, data transfer).
5. **Watch one person use it on their own design** without help. No test replaces that.

## Parked

- **Sign in with Figma.** Would remove the token step. Needs a public OAuth app, which Figma reviews.
- **`.fig` upload.** The format is private to Figma. Uploading one gives export instructions.
- **Figma API allowance.** Your own token works again as of 2026-12-22. Visitors use their own tokens and allowance.

## Decide

- **CLAUDE.md still describes this as a benchmark** with "a polished product UI" out of scope, and a Dec 27 deadline for Method A. This work followed your newer request instead. The benchmark on `feat/ai-qa-benchmark` is untouched. Update CLAUDE.md if the direction changed for good.
