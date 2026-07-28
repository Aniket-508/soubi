---
packages:
  "soubi": patch
---

## Protect existing install configuration

Abort installs and uninstalls on malformed or unreadable ownership and shared
JSON files instead of treating them as empty and overwriting user state.
