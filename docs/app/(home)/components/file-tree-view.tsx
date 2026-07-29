"use client";

import type { ReactNode } from "react";
import { useState } from "react";

import { cn } from "@/lib/cn";

export interface FileTreeItem {
  code: ReactNode;
  description: string;
  fileName: string;
  name: string;
}

export const FileTreeView = function FileTreeView({
  items,
  heading,
}: {
  items: FileTreeItem[];
  heading?: ReactNode;
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selected = items[selectedIndex];

  const board = (
    <div className="relative mt-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-12 -right-4 -left-4 h-px sm:-right-14 sm:-left-14"
        style={{
          background:
            "linear-gradient(to right, transparent, var(--ds-gray-400) 7.5%, var(--ds-gray-400) 92.5%, transparent)",
        }}
      />
      <div className="mx-auto max-w-5xl">
        <div className="relative overflow-hidden rounded-t-xl border bg-background-100">
          <div className="grid grid-cols-[240px_1fr]">
            <div className="border-r">
              <div className="flex h-12 items-center border-b px-4">
                <span className="font-medium text-gray-1000 text-sm">
                  plugin/
                </span>
              </div>
              <div className="space-y-0.5 p-2">
                {items.map((item, index) => (
                  <button
                    className={cn(
                      "group flex w-full cursor-pointer items-center rounded-md px-3 py-2 text-left text-sm transition-colors",
                      selectedIndex === index
                        ? "bg-gray-100 text-gray-1000"
                        : "text-gray-700 hover:bg-gray-100/60 hover:text-gray-1000"
                    )}
                    key={item.name}
                    onClick={() => setSelectedIndex(index)}
                    type="button"
                  >
                    {item.name}
                    {index > 0 ? (
                      <span
                        className={cn(
                          "ml-auto font-mono text-label-12-mono!",
                          selectedIndex === index
                            ? "text-gray-900"
                            : "text-gray-500"
                        )}
                      >
                        optional
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex min-h-[492px] min-w-0 flex-col">
              <div className="flex h-12 items-center border-b px-4">
                <span className="font-medium text-gray-1000 text-sm">
                  {selected.fileName}
                </span>
              </div>
              <p className="border-b px-4 py-3 text-copy-14 text-gray-900">
                {selected.description}
              </p>
              <div className="grow pb-6 [&>div]:mb-0">{selected.code}</div>
            </div>
          </div>
        </div>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -bottom-1 -mx-2 h-12 bg-linear-to-t from-background-200 to-transparent"
      />
    </div>
  );

  const mobile = (
    <div>
      {heading}
      <div className="mt-8 space-y-4">
        {items.map((item, index) => (
          <div
            className="overflow-hidden rounded-xl border bg-background-100"
            key={item.name}
          >
            <div className="flex h-12 items-center border-b px-4">
              <span className="font-medium text-gray-1000 text-sm">
                {item.fileName}
              </span>
              {index > 0 ? (
                <span className="ml-auto font-mono text-gray-500 text-label-12-mono">
                  optional
                </span>
              ) : null}
            </div>
            <p className="border-b px-4 py-3 text-copy-14 text-gray-900">
              {item.description}
            </p>
            <div className="pb-2 [&>div]:mb-0">{item.code}</div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <div className="md:hidden">{mobile}</div>
      <div className="mt-4 hidden md:block">
        {heading}
        {board}
      </div>
    </>
  );
};
