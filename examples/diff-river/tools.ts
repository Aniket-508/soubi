import { execFileSync } from "node:child_process";

import { defineTools } from "@soubi/runtime";

export default defineTools([
  {
    name: "diff-stats",
    description: "Compute additions/deletions/files-changed for the current diff.",
    inputSchema: {
      type: "object",
      properties: {
        base: { type: "string", description: "Base ref to diff against." },
      },
    },
    execute(args) {
      const base = typeof args.base === "string" && args.base ? args.base : "HEAD";
      try {
        const out = execFileSync("git", ["diff", "--shortstat", base], {
          encoding: "utf8",
        });
        return out.trim() || "No changes.";
      } catch (err) {
        return `Unable to compute diff stats: ${(err as Error).message}`;
      }
    },
  },
]);
