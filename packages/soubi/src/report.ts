import type { CompileResult, HarnessOutput } from "./compiler/index.js";

const c = {
  bold: "\u001B[1m",
  cyan: "\u001B[36m",
  dim: "\u001B[2m",
  gray: "\u001B[90m",
  green: "\u001B[32m",
  red: "\u001B[31m",
  reset: "\u001B[0m",
  yellow: "\u001B[33m",
};

const enabled = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (color: string, s: string): string =>
  enabled ? `${color}${s}${c.reset}` : s;

const reportHarness = (out: HarnessOutput): void => {
  const { displayName, excluded, files, failures, warnings } = out;
  const status = excluded
    ? paint(c.red, "excluded")
    : paint(c.green, `${files.length} files`);
  console.log(`\n  ${paint(c.cyan, displayName.padEnd(16))} ${status}`);
  for (const f of failures) {
    console.log(
      `    ${paint(c.red, "✗ unsupported-hard")} ${paint(c.gray, `[${f.feature}]`)} ${f.subject}: ${f.message}`
    );
  }
  for (const w of warnings) {
    const tag =
      w.tier === "drop"
        ? paint(c.yellow, "⚠ drop")
        : paint(c.yellow, "↓ degrade");
    console.log(
      `    ${tag} ${paint(c.gray, `[${w.feature}]`)} ${w.subject}: ${w.message}`
    );
  }
};

const reportSummary = (result: CompileResult): void => {
  const built = result.outputs.filter((o) => !o.excluded).length;
  const excluded = result.outputs.length - built;
  const parts = [
    paint(c.green, `${built} built`),
    excluded > 0 ? paint(c.red, `${excluded} excluded`) : "",
    result.warnings.length > 0
      ? paint(c.yellow, `${result.warnings.length} warnings`)
      : paint(c.dim, "0 warnings"),
  ].filter(Boolean);
  console.log(
    `\n  ${paint(c.bold, "Summary:")} ${parts.join(paint(c.dim, " · "))}\n`
  );
};

export const reportCompile = (result: CompileResult): void => {
  console.log(paint(c.bold, `\nSoubi · ${result.pluginId}`));
  for (const out of result.outputs) {
    reportHarness(out);
  }
  reportSummary(result);
};
