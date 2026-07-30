import { defineTools } from "soubi";

export default defineTools([
  {
    description: "Echo a value for end-to-end verification.",
    execute(args) {
      return { value: args.value ?? null };
    },
    inputSchema: {
      properties: {
        value: { type: "string" },
      },
      required: ["value"],
      type: "object",
    },
    name: "echo",
  },
]);
