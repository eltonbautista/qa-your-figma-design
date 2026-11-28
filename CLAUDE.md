# Project rules

## Learning log (applies to every task)
After each task in the plan is done (tests pass, before committing):
1. Append an entry to `docs/build-log.md` with:
   - **Task:** name and number from the plan
   - **What was built:** 2–3 plain-language sentences
   - **Key decisions:** what was chosen, what the alternatives were, and why
   - **Concepts to know:** anything I should be able to explain in an interview, each explained in 1–2 sentences
   - **Interview check:** 1–2 questions an interviewer might ask about this task, with short answers
   - **Files changed:** list
2. Show me a 3–5 line summary of that entry in the terminal.
3. Commit the code and the log entry together.

If subagents do the work, the main session writes the log entry after reviewing their output.

## When the project is finished
Using `docs/build-log.md`, write `docs/case-study.md` in first person and plain language, with no hype:
- The problem and who it's for
- Architecture (include a Mermaid diagram)
- Key decisions and trade-offs
- How I used AI: skills and plugins, the plan, what I changed or rejected, how I verified the work
- Testing and QA approach
- Results, limitations, and what I'd build next
- Interview prep: the 10 most likely questions with answers
