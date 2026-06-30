---
name: diff-review
description: Systematically review a unified diff for correctness, security, and style.
allowed-tools:
  - Read
  - Grep
  - Bash
# Non-trivial custom frontmatter field — not part of any fixed SDK schema.
# ap-sdk would drop this; Soubi passes it through to every target that tolerates
# unknown SKILL.md frontmatter (OpenCode's docs confirm unknown fields are
# silently ignored, so passthrough is safe).
risk-tier: high
review-rubric: ./reference.json
---

# Diff review

Use this skill whenever you are handed a unified diff and asked to review it.

## Procedure

1. Load the rubric in `reference.json` (shipped alongside this skill) and apply
   each category in order.
2. For every finding, cite the exact file and line range.
3. Classify each finding by the rubric's severity scale.
4. End with a single **verdict**: `approve`, `approve-with-nits`, or
   `request-changes`.

The `reference.json` asset travels with this skill to every harness that
supports skill-adjacent resource files.
