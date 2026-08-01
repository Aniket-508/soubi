---
packages:
  "soubi": patch
---

## Preserve escaped frontmatter strings

Decode quoted scalar escapes and safely serialize multiline strings so skill
metadata survives a Soubi compile without visible backslashes or truncated
content.
