import { highlight } from "fumadocs-core/highlight";
import Link from "next/link";
import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

import { GradientBorder } from "./gradient-border";

const files = [
  {
    code: `import { defineConfig } from "soubi";

export default defineConfig({
  id: "my-plugin",
  version: "1.0.0",
});`,
    fileName: "plugin.config.ts",
    lang: "typescript",
  },
  {
    code: `claude/.claude-plugin/
codex/.codex-plugin/
gemini/gemini-extension.json
opencode/opencode.json
cursor/.cursor/
copilot/.github/
windsurf/.windsurf/
pi/extension.ts
kiro/.kiro/
amp/.amp/plugins/
droid/.factory-plugin/`,
    fileName: ".soubi-out/",
    lang: "text",
  },
] as const;

const HighlightedPre = function HighlightedPre({
  children,
  ...props
}: ComponentProps<"pre">) {
  return (
    <pre
      {...props}
      className={cn(
        props.className,
        "overflow-x-auto rounded-none border-0 bg-transparent! px-4 py-4 text-[13px] text-gray-1000!"
      )}
    >
      {children}
    </pre>
  );
};

const renderCode = (file: (typeof files)[number]) =>
  highlight(file.code, {
    components: {
      pre: HighlightedPre,
    },
    defaultColor: false,
    lang: file.lang,
    themes: {
      dark: "github-dark",
      light: "github-light",
    },
  });

export const NativeArtifacts = async function NativeArtifacts() {
  const rendered = await Promise.all(files.map(renderCode));

  return (
    <section className="px-4 py-24">
      <div className="mx-auto max-w-5xl">
        <h2 className="text-center font-medium! text-heading-32 tracking-tighter text-gray-1000 sm:text-heading-40">
          Native artifacts, yours to inspect.
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-center text-gray-900">
          Soubi compiles your source into every target’s own files. There is no
          compatibility runtime between the harness and your plugin.
        </p>

        <div className="relative mt-16 rounded-xl p-5">
          <GradientBorder />
          <div className="grid gap-4 md:grid-cols-2">
            {files.map((file, index) => (
              <div
                className="overflow-hidden rounded-lg material-small"
                key={file.fileName}
              >
                <div className="flex h-12 items-center gap-2 border-b px-4">
                  <span className="text-gray-1000 text-sm">
                    {file.fileName}
                  </span>
                </div>
                <div className="overflow-x-auto text-[13px] [&>div]:mb-0">
                  {rendered[index]}
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="mx-auto mt-6 max-w-2xl text-center text-balance text-copy-14 text-gray-900">
          One harness opting out never blocks the rest.{" "}
          <Link
            className="text-gray-1000 underline decoration-gray-400 underline-offset-2"
            href="/docs/architecture"
          >
            See how compilation works
          </Link>
        </p>
      </div>
    </section>
  );
};
