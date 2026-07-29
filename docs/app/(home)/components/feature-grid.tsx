import {
  Braces,
  FileText,
  FolderTree,
  GitFork,
  PackageCheck,
  ShieldCheck,
} from "lucide-react";
import type { ReactNode } from "react";

const features: {
  description: string;
  icon: ReactNode;
  label: string;
}[] = [
  {
    description:
      "Markdown playbooks stay focused, portable, and close to their supporting files.",
    icon: <FileText className="text-gray-1000" size={16} />,
    label: "Skills",
  },
  {
    description:
      "Every target receives the manifests, directories, and configuration it loads directly.",
    icon: <PackageCheck className="text-gray-1000" size={16} />,
    label: "Native output",
  },
  {
    description:
      "Commands and specialist agents map to each harness’s first-class interaction model.",
    icon: <GitFork className="text-gray-1000" size={16} />,
    label: "Commands & agents",
  },
  {
    description:
      "Hooks and tools become native configuration, callbacks, extensions, or MCP servers.",
    icon: <Braces className="text-gray-1000" size={16} />,
    label: "Hooks & tools",
  },
  {
    description:
      "References, scripts, and configuration files travel with the features that use them.",
    icon: <FolderTree className="text-gray-1000" size={16} />,
    label: "Companion assets",
  },
  {
    description:
      "Explicit fallback tiers reveal every lossy mapping and isolate incompatible targets.",
    icon: <ShieldCheck className="text-gray-1000" size={16} />,
    label: "Honest fallbacks",
  },
];

export const FeatureGrid = function FeatureGrid() {
  return (
    <section className="px-6 py-24">
      <div className="mx-auto max-w-5xl">
        <h2 className="text-center font-medium! text-heading-32 tracking-tighter text-gray-1000 sm:text-heading-40">
          Everything you need for production agent plugins.
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-center text-balance text-gray-900">
          Start with one instruction file, then add capabilities only when your
          plugin needs them.
        </p>
        <ul className="mt-16 grid list-none gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <li className="flex flex-col gap-3" key={feature.label}>
              <div className="flex items-center gap-2">
                {feature.icon}
                <span className="font-medium! text-heading-16 text-gray-1000">
                  {feature.label}
                </span>
              </div>
              <p className="text-copy-16 text-gray-900">
                {feature.description}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};
