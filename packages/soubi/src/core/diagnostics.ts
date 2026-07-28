import type {
  BuildFailure,
  BuildWarning,
  FeatureKind,
  HarnessId,
} from "./types.js";

export const warnDrop = function warnDrop(
  harness: HarnessId,
  feature: FeatureKind,
  subject: string,
  message: string
): BuildWarning {
  return {
    feature,
    harness,
    message,
    severity: "warning",
    subject,
    tier: "drop",
  };
};

export const warnDegrade = function warnDegrade(
  harness: HarnessId,
  feature: FeatureKind,
  subject: string,
  message: string
): BuildWarning {
  return {
    feature,
    harness,
    message,
    severity: "warning",
    subject,
    tier: "degrade",
  };
};

export const failHard = function failHard(
  harness: HarnessId,
  feature: FeatureKind,
  subject: string,
  message: string
): BuildFailure {
  return {
    feature,
    harness,
    message,
    severity: "failure",
    subject,
    tier: "unsupported-hard",
  };
};
