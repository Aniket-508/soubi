import { defineTools } from "@soubi/runtime";

/**
 * A shared custom tool. On Claude/Codex this `drop`s (those harnesses need an
 * MCP server, which Soubi does not auto-generate). On OpenCode it is `support`ed
 * — codegen'd into `tool/diff-stats.ts` in the emitted plugin module tree.
 */
export default defineTools([
  {
    name: "diff-stats",
    description: "Compute additions/deletions/files-changed for the current diff.",
    parameters: {
      type: "object",
      properties: {
        base: { type: "string", description: "Base ref to diff against." },
      },
    },
    jsSource: `const base = (args && args.base) || "HEAD";
const out = await $\`git diff --shortstat \${base}\`.text();
return out.trim();`,
  },
]);
