import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

type LogoProps = ComponentProps<"svg">;

export const Logo = ({ className, ...props }: LogoProps) => (
  <svg
    aria-hidden="true"
    className={cn("size-4 shrink-0", className)}
    fill="currentColor"
    focusable="false"
    viewBox="0 0 200 200"
    {...props}
  >
    <path d="M133.194 16.52s50.796 50.19 50.686 83.63c-.614 33.151-50.48 84.146-83.88 83.853-33.194-.222-83.99-50.413-83.88-83.853.614-33.151 50.48-84.146 50.48-84.146L100 66.552z" />
  </svg>
);
