/**
 * Tiny builders for the diagnostics adapters emit. Kept in core (pure, zero-dep)
 * so every adapter produces uniformly-shaped warnings/failures.
 */

import type {
  BuildFailure,
  BuildWarning,
  FeatureKind,
  HarnessId,
} from "./types.js";

export function warnDrop(
  harness: HarnessId,
  feature: FeatureKind,
  subject: string,
  message: string,
): BuildWarning {
  return { severity: "warning", harness, feature, subject, tier: "drop", message };
}

export function warnDegrade(
  harness: HarnessId,
  feature: FeatureKind,
  subject: string,
  message: string,
): BuildWarning {
  return {
    severity: "warning",
    harness,
    feature,
    subject,
    tier: "degrade",
    message,
  };
}

export function failHard(
  harness: HarnessId,
  feature: FeatureKind,
  subject: string,
  message: string,
): BuildFailure {
  return {
    severity: "failure",
    harness,
    feature,
    subject,
    tier: "unsupported-hard",
    message,
  };
}
