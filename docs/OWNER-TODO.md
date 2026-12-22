# For the owner

Things only you can do. Nothing here blocks the code.

## Live

The site is deployed at qa-your-figma-design.vercel.app. After any change to checking, run `npm run smoke -- https://qa-your-figma-design.vercel.app` (about a minute; wait 10 minutes between runs, or the built-in limit refuses you). If the demo check fails, set `QA_RUN_MODE=off` in Vercel while it's fixed; the rest of the site keeps working.

- **One check hung on 2026-12-22** and the cause isn't known (build log, Public launch 11). If it happens again, look at that request in Vercel → Logs.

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
