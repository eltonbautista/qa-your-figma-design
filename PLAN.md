# PLAN

Detailed plan: `docs/superpowers/plans/2026-11-28-figma-to-code-qa.md`. Design: `docs/superpowers/specs/2026-11-28-figma-to-code-qa-design.md`.

**Done** = run against Mainit Pa! `Desktop / 1440` (`EwUt6aOlPH32JWYOH5Xr6Z`, node `1:198`), the tool reports all 7 defects in `fixtures/mainit-pa/BUGS.md` with 0 false positives. This is checked by the answer-key test (`npm run e2e -- answer-key`).

After every milestone: tests pass → build-log entry (`docs/build-log.md`) → commit.

| # | Milestone | Proves |
|---|---|---|
| 1 | Scaffold, shared types, Figma URL parsing | `npm test`, `npm run build` |
| 2 | Figma REST client, recorded fixture, normalisation | all 7 bug values read from the real file |
| 3 | Clean Mainit Pa! reference page | the 7 bug sites are correct on the page |
| 4 | Page capture (Playwright) | styles and boxes read from the page |
| 5 | Pairing design layers ↔ page elements | every bug site paired |
| 6 | Comparison rules + knock-on suppression | 7/7 found, 0 false positives (unit level) |
| 7 | Pixel diff, pipeline, CLI, answer-key test | **Done condition**, end to end |
| 8 | Claude explanations + validated fallback | no invented findings |
| 9 | Results viewer (slider / overlay / diff) | viewer e2e |
| 10 | Local-only run form | route tests |
| 11 | Real run, README, case study (deploy prepared) | final |
