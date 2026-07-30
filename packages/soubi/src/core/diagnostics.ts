import type {
  BuildFailure,
  BuildWarning,
  FeatureKind,
  HarnessId,
} from "./types.js";

export const warnDrop = (
  harness: HarnessId,
  feature: FeatureKind,
  subject: string,
  message: string
): BuildWarning => ({
  feature,
  harness,
  message,
  severity: "warning",
  subject,
  tier: "drop",
});

export const warnDegrade = (
  harness: HarnessId,
  feature: FeatureKind,
  subject: string,
  message: string
): BuildWarning => ({
  feature,
  harness,
  message,
  severity: "warning",
  subject,
  tier: "degrade",
});

export const failHard = (
  harness: HarnessId,
  feature: FeatureKind,
  subject: string,
  message: string
): BuildFailure => ({
  feature,
  harness,
  message,
  severity: "failure",
  subject,
  tier: "unsupported-hard",
});
