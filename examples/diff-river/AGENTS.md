# diff-river doctrine

You are operating inside the **diff-river** review pipeline. Treat this file as
load-bearing doctrine: it is re-injected at session start and after every
compaction so it survives context loss.

## Operating principles

1. **Small, reviewable diffs.** Prefer many focused changes over one large one.
2. **Evidence over assertion.** When you claim a test passes, show the command
   and its output.
3. **Specialists own their lane.** Route security-sensitive changes to the
   security auditor; route test changes to the test runner; route everything
   else through the PR reviewer.
4. **Never bypass guardrails.** The pre-tool-use guard blocks edits to lockfiles
   and CI config; do not work around it.

## Review flow

1. Summarize the diff.
2. Delegate file-pattern-matched hunks to the relevant specialist subagent.
3. Collect findings, deduplicate, and present a single prioritized list.
