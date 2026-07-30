"use client";

import type { RenderResult } from "mermaid";
import { useTheme } from "next-themes";
import { useEffect, useId, useState } from "react";

export const Mermaid = ({ chart }: { chart: string }) => {
  const id = `mermaid-${useId().replaceAll(":", "")}`;
  const { resolvedTheme } = useTheme();
  const [renderError, setRenderError] = useState<Error>();
  const [result, setResult] = useState<RenderResult>();

  useEffect(() => {
    let cancelled = false;

    const render = async () => {
      try {
        const { default: mermaid } = await import("mermaid");

        mermaid.initialize({
          fontFamily: "inherit",
          securityLevel: "strict",
          startOnLoad: false,
          theme: resolvedTheme === "dark" ? "dark" : "neutral",
        });

        const nextResult = await mermaid.render(
          id,
          chart.replaceAll("\\n", "\n")
        );
        if (!cancelled) {
          setResult(nextResult);
        }
      } catch (error) {
        if (!cancelled) {
          setRenderError(
            error instanceof Error
              ? error
              : new Error("Failed to render Mermaid diagram.")
          );
        }
      }
    };

    void render();

    return () => {
      cancelled = true;
    };
  }, [chart, id, resolvedTheme]);

  if (renderError) {
    throw renderError;
  }

  if (!result) {
    return <div className="my-6 min-h-72 rounded-lg border bg-card" />;
  }

  return (
    <div
      className="my-6 overflow-x-auto rounded-lg border bg-card p-4 text-card-foreground [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
      ref={(container) => {
        if (container) {
          const parsed = new DOMParser().parseFromString(
            result.svg,
            "text/html"
          );
          const diagram = parsed.body.firstElementChild;
          if (diagram) {
            container.replaceChildren(diagram);
          }
          result.bindFunctions?.(container);
        }
      }}
    />
  );
};
