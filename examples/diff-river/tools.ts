import { execFileSync } from "node:child_process";

import { defineTools } from "@soubi/runtime";

export default defineTools([
  {
    description:
      "Compute additions/deletions/files-changed for the current diff.",
    execute(args) {
      const base =
        typeof args.base === "string" && args.base ? args.base : "HEAD";
      try {
        const out = execFileSync("git", ["diff", "--shortstat", base], {
          encoding: "utf-8",
        });
        return out.trim() || "No changes.";
      } catch (error) {
        return `Unable to compute diff stats: ${(error as Error).message}`;
      }
    },
    inputSchema: {
      properties: {
        base: { description: "Base ref to diff against.", type: "string" },
      },
      type: "object",
    },
    name: "diff-stats",
  },
]);
