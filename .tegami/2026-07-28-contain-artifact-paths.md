---
packages:
  "soubi": patch
---

## Contain generated and installed paths

Reject unsafe artifact and install-manifest paths before Soubi writes or
deletes files, while preserving target-local compiler failures.
