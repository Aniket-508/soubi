"use client";

import { Check, Copy } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/lib/cn";

const humanCommand = "npx soubi@latest init my-plugin";
const agentCommand = "Read /llms.txt and add Soubi to this project.";

export type InstallAudience = "agents" | "humans";

export const InstallSwitcher = ({
  className,
  value,
  onValueChange,
}: {
  className?: string;
  value: InstallAudience;
  onValueChange: (value: InstallAudience) => void;
}) => {
  const [copied, setCopied] = useState(false);
  const [commandWidth, setCommandWidth] = useState<number>();
  const measureRef = useRef<HTMLSpanElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>(null);
  const shouldReduceMotion = useReducedMotion();
  const command = value === "humans" ? humanCommand : agentCommand;

  useLayoutEffect(() => {
    if (measureRef.current) {
      setCommandWidth(measureRef.current.getBoundingClientRect().width);
    }
  }, [command]);

  useEffect(
    () => () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    },
    []
  );

  const selectAudience = (nextAudience: InstallAudience) => {
    setCopied(false);
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    onValueChange(nextAudience);
  };

  const copy = async () => {
    const copyText =
      value === "agents"
        ? `Read ${window.location.origin}/llms.txt and add Soubi to this project.`
        : humanCommand;

    await navigator.clipboard.writeText(copyText);
    setCopied(true);
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = setTimeout(() => setCopied(false), 1000);
  };

  return (
    <div
      className={cn(
        "flex w-auto flex-col items-start gap-2 text-center",
        className
      )}
    >
      <div className="flex items-center">
        <button
          aria-pressed={value === "humans"}
          className="flex cursor-pointer touch-manipulation items-center gap-1.5 whitespace-nowrap rounded-sm border-none bg-transparent px-3 py-2 font-medium! text-gray-900 text-label-13! outline-2 outline-transparent outline-offset-2 transition-colors hover:text-gray-1000 focus-visible:outline-gray-1000 data-[active]:text-gray-1000"
          data-active={value === "humans" ? "" : undefined}
          onClick={() => selectAudience("humans")}
          type="button"
        >
          For you
        </button>
        <div className="h-3 w-px bg-gray-alpha-400" />
        <button
          aria-pressed={value === "agents"}
          className="flex cursor-pointer touch-manipulation items-center gap-1.5 whitespace-nowrap rounded-sm border-none bg-transparent px-3 py-2 font-medium! text-gray-900 text-label-13! outline-2 outline-transparent outline-offset-2 transition-colors hover:text-gray-1000 focus-visible:outline-gray-1000 data-[active]:text-gray-1000"
          data-active={value === "agents" ? "" : undefined}
          onClick={() => selectAudience("agents")}
          type="button"
        >
          For your agent
        </button>
      </div>
      <motion.div
        className="group relative flex max-w-[calc(100vw-48px)] items-center gap-1 rounded-full py-2 pr-3 pl-5 transition-colors material-small"
        layout
        onClick={(event) => {
          if (!window.getSelection()?.toString()) {
            event.currentTarget
              .querySelector<HTMLButtonElement>("button")
              ?.click();
          }
        }}
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : { bounce: 0, duration: 0.4, type: "spring" }
        }
      >
        <span className="block pr-1 text-gray-500 text-label-14-mono!">$</span>
        <motion.span
          animate={
            commandWidth === undefined
              ? undefined
              : { width: shouldReduceMotion ? "auto" : commandWidth }
          }
          className="relative block min-w-0 overflow-hidden text-gray-1000 text-label-14-mono!"
          initial={false}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { bounce: 0, duration: 0.4, type: "spring" }
          }
        >
          <span
            aria-hidden="true"
            className="pointer-events-none invisible absolute whitespace-nowrap"
            ref={measureRef}
          >
            {command}
          </span>
          <AnimatePresence initial={false} mode="wait">
            <motion.code
              animate={{ filter: "blur(0px)", opacity: 1 }}
              className="block overflow-hidden text-ellipsis whitespace-nowrap py-1"
              exit={{ filter: "blur(1px)", opacity: 0 }}
              initial={{ filter: "blur(1px)", opacity: 0 }}
              key={value}
              transition={
                shouldReduceMotion ? { duration: 0 } : { duration: 0.15 }
              }
            >
              {command}
            </motion.code>
          </AnimatePresence>
        </motion.span>
        <button
          aria-label={copied ? "Copied" : "Copy command"}
          className="relative flex size-8 shrink-0 translate-x-0.5 cursor-pointer touch-manipulation items-center justify-center rounded-full border-none bg-transparent text-gray-1000 outline-2 outline-transparent outline-offset-2 transition-colors hover:bg-gray-alpha-200 group-hover:bg-gray-alpha-100 focus-visible:outline-gray-1000"
          onClick={(event) => {
            event.stopPropagation();
            void copy();
          }}
          type="button"
        >
          <AnimatePresence initial={false}>
            {!copied && (
              <motion.span
                animate={{
                  filter: "blur(0px)",
                  opacity: 1,
                  transform: "scale(1)",
                }}
                className="absolute inset-0 flex items-center justify-center"
                exit={{
                  filter: "blur(1px)",
                  opacity: 0,
                  transform: "scale(0.5)",
                }}
                initial={{
                  filter: "blur(1px)",
                  opacity: 0,
                  transform: "scale(0.5)",
                }}
                key="copy"
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : { duration: 0.2, ease: [0.23, 1, 0.32, 1] }
                }
              >
                <Copy size={16} />
              </motion.span>
            )}
          </AnimatePresence>
          <AnimatePresence initial={false}>
            {copied && (
              <motion.span
                animate={{
                  filter: "blur(0px)",
                  opacity: 1,
                  transform: "scale(1)",
                }}
                className="absolute inset-0 flex items-center justify-center"
                exit={{
                  filter: "blur(1px)",
                  opacity: 0,
                  transform: "scale(0.5)",
                }}
                initial={{
                  filter: "blur(1px)",
                  opacity: 0,
                  transform: "scale(0.5)",
                }}
                key="check"
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : { duration: 0.2, ease: [0.23, 1, 0.32, 1] }
                }
              >
                <Check size={16} />
              </motion.span>
            )}
          </AnimatePresence>
        </button>
      </motion.div>
    </div>
  );
};
