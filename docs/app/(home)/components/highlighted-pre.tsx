import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

export const createHighlightedPre = (className: string) => {
  const HighlightedPre = ({
    children,
    className: inheritedClassName,
    ...props
  }: ComponentProps<"pre">) => (
    <pre {...props} className={cn(inheritedClassName, className)}>
      {children}
    </pre>
  );

  return HighlightedPre;
};
