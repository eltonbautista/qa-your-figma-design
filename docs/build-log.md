# Build log

One entry per completed plan task. See `CLAUDE.md` for the entry format.

## Task 1 — Scaffold, shared types, Figma URL parsing

**What was built:** A Next.js 16 + TypeScript app (App Router, no Tailwind) with Vitest for unit tests and Playwright Test for browser tests. All the data shapes the tool passes around (design elements, page elements, findings, results) now live in one types file. A small function turns any Figma frame link into the file key and node ID the API needs.

**Key decisions:**
- **Types first.** The shared types were defined before any logic, so every later task codes against the same contract instead of inventing its own field names. The alternative, letting types emerge task by task, tends to drift once several agents work on separate pieces.
- **Built-in URL parser.** The link parser uses the browser-standard `URL` class rather than a regex. It decodes `%3A` for free, and the domain check (`figma.com` or a subdomain) is easy to get right. A regex would have been shorter but more fragile.
- **Two test runners.** Vitest handles fast logic tests and Playwright Test handles browser tests. Each does one job well.

**Concepts to know:**
- *Figma node ID:* every layer has an ID like `1:198`. In URLs the colon becomes a dash (`node-id=1-198`), so the parser converts it back.
- *Branch URLs:* a Figma branch has its own key, `/design/<file>/branch/<branchKey>/…`, and the API needs the branch key, not the main file's.
- *Test-driven development (TDD):* write the test, watch it fail for the expected reason, then write just enough code to pass. The failing run proves the test can catch the bug.

**Interview check:**
- *Why write the types before any code?* — They're the contract between pipeline stages: normalise → capture → pair → compare. Fixing them early means the stages can be built and tested separately, even by different people or agents.
- *How do you stop someone passing a lookalike domain?* — Check `hostname === 'figma.com' || hostname.endsWith('.figma.com')` on the parsed URL. A substring check would accept `evilfigma.com`.

**Files changed:** `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `vitest.config.ts`, `playwright.config.ts`, `.gitignore`, `.env.example`, `src/app/*` (scaffold), `src/lib/types.ts`, `src/lib/figma/url.ts`, `tests/unit/url.test.ts`, `AGENTS.md`, `docs/build-log.md`
