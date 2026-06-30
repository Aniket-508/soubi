import type { CompileResult, HarnessOutput } from "@soubi/compiler";

const c = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
};

const enabled = process.stdout.isTTY && !process.env.NO_COLOR;
function paint(color: string, s: string): string {
  return enabled ? `${color}${s}${c.reset}` : s;
}

export function reportCompile(result: CompileResult): void {
  console.log(paint(c.bold, `\nSoubi · ${result.pluginId}`));
  for (const out of result.outputs) {
    reportHarness(out);
  }
  reportSummary(result);
}

function reportHarness(out: HarnessOutput): void {
  const status = out.excluded
    ? paint(c.red, "excluded")
    : paint(c.green, `${out.files.length} files`);
  console.log(
    `\n  ${paint(c.cyan, out.displayName.padEnd(16))} ${status}`,
  );
  for (const f of out.failures) {
    console.log(
      `    ${paint(c.red, "✗ unsupported-hard")} ${paint(c.gray, `[${f.feature}]`)} ${f.subject}: ${f.message}`,
    );
  }
  for (const w of out.warnings) {
    const tag = w.tier === "drop" ? paint(c.yellow, "⚠ drop") : paint(c.yellow, "↓ degrade");
    console.log(
      `    ${tag} ${paint(c.gray, `[${w.feature}]`)} ${w.subject}: ${w.message}`,
    );
  }
}

function reportSummary(result: CompileResult): void {
  const built = result.outputs.filter((o) => !o.excluded).length;
  const excluded = result.outputs.length - built;
  const parts = [
    paint(c.green, `${built} built`),
    excluded > 0 ? paint(c.red, `${excluded} excluded`) : "",
    result.warnings.length > 0
      ? paint(c.yellow, `${result.warnings.length} warnings`)
      : paint(c.dim, "0 warnings"),
  ].filter(Boolean);
  console.log(`\n  ${paint(c.bold, "Summary:")} ${parts.join(paint(c.dim, " · "))}\n`);
}
