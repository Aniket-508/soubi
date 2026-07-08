#!/usr/bin/env bash
# Shipped verbatim by Soubi (executable bit preserved). Collects the current
# diff against a base ref for the review pipeline.
set -euo pipefail
base="${1:-HEAD}"
git diff --stat "$base"
