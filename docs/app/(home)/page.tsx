import {
  Braces,
  FileText,
  FolderTree,
  GitFork,
  PackageCheck,
  ShieldCheck,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import {
  AudienceInstall,
  LandingExplorer,
} from "@/components/landing-explorer";

export const metadata: Metadata = {
  description:
    "Author one agent plugin as a folder of files, then compile it into native artifacts for twenty-two coding-agent harnesses.",
  title: "Soubi — The framework for agent plugins",
};

const harnesses = [
  { name: "Claude Code", output: ".claude-plugin/" },
  { name: "Codex", output: ".codex-plugin/" },
  { name: "Gemini CLI", output: "gemini-extension.json" },
  { name: "OpenCode", output: "opencode.json" },
  { name: "Cursor", output: ".cursor/" },
  { name: "GitHub Copilot", output: ".github/" },
  { name: "Windsurf", output: ".windsurf/" },
  { name: "Pi", output: "extension.ts" },
  { name: "Hermes Agent", output: ".hermes/plugins/" },
  { name: "Kiro CLI", output: ".kiro/" },
  { name: "Amp", output: ".amp/plugins/" },
  { name: "Factory Droid", output: ".factory-plugin/" },
  { name: "OMP", output: "extension.ts" },
  { name: "Devin CLI", output: ".devin-plugin/" },
  { name: "Kimi Code CLI", output: "kimi.plugin.json" },
  { name: "Qoder CLI", output: ".qoder/" },
  { name: "Kilo Code CLI", output: ".kilo/" },
  { name: "MastraCode", output: ".mastracode/" },
  { name: "Grok CLI", output: ".grok/plugins/" },
  { name: "Antigravity CLI", output: ".agents/plugins/" },
  { name: "Maki", output: "plugins/*.lua" },
  { name: "Herdr", output: "herdr-plugin.toml" },
] as const;

const features = [
  {
    copy: "Markdown playbooks stay focused, portable, and close to their supporting files.",
    icon: FileText,
    title: "Skills",
  },
  {
    copy: "Every target receives the manifests, directories, and configuration it loads directly.",
    icon: PackageCheck,
    title: "Native output",
  },
  {
    copy: "Commands and specialist agents map to each harness's first-class interaction model.",
    icon: GitFork,
    title: "Commands & agents",
  },
  {
    copy: "Hooks and tools become native configuration, callbacks, extensions, or MCP servers.",
    icon: Braces,
    title: "Hooks & tools",
  },
  {
    copy: "Adjacent references, scripts, and configuration files ship with the features that use them.",
    icon: FolderTree,
    title: "Companion assets",
  },
  {
    copy: "Explicit fallback tiers reveal every lossy mapping and isolate incompatible targets.",
    icon: ShieldCheck,
    title: "Honest fallbacks",
  },
] as const;

export default function HomePage() {
  return (
    <div className="soubi-landing">
      <section className="soubi-hero-stage">
        <div className="soubi-hero">
          <div aria-hidden="true" className="soubi-hero-emblem">
            <Image alt="" fill priority sizes="600px" src="/soubi.svg" />
          </div>
          <div className="soubi-hero-content">
            <h1>
              The framework for
              <br />
              building agent plugins
            </h1>
            <p>
              Build one portable plugin with a folder. Ship it natively to every
              coding-agent harness.
            </p>
            <AudienceInstall />
          </div>
        </div>
      </section>

      <section className="soubi-directory-section">
        <div className="soubi-section-heading">
          <h2>
            Your <span className="soubi-inline-file">plugin/</span> is a
            directory
          </h2>
          <p>
            An <code>AGENTS.md</code> file is enough to begin. Skills, commands,
            subagents, hooks, tools, and companion files are optional building
            blocks you add as the plugin grows.
          </p>
        </div>
        <LandingExplorer />
      </section>

      <section className="soubi-skills-section">
        <div className="soubi-section-heading">
          <p className="soubi-eyebrow">Soubi Skills</p>
          <h2>Portable playbooks, loaded when they matter.</h2>
          <p>
            Put a <code>SKILL.md</code> inside <code>skills/</code>. Soubi keeps
            its instructions, open frontmatter, and adjacent resources together
            across every supported harness.
          </p>
        </div>

        <div className="soubi-code-pair">
          <article className="soubi-code-card">
            <header>skills/review/SKILL.md</header>
            <pre>
              <code>{`---
name: review
description: Review a change
---

Inspect the relevant diff.
Run focused verification.
Report concrete findings.`}</code>
            </pre>
          </article>
          <article className="soubi-code-card">
            <header>skills/review/</header>
            <pre>
              <code>{`review/
├── SKILL.md
├── checklist.md
├── severity.json
└── scripts/
    └── inspect.sh

# Everything travels together.`}</code>
            </pre>
          </article>
        </div>
      </section>

      <section className="soubi-native-section">
        <div className="soubi-section-heading">
          <h2>Works natively with every harness.</h2>
          <p>
            Soubi compiles your source into each target’s own files. There is no
            compatibility runtime between the harness and your plugin.
          </p>
        </div>

        <div className="soubi-code-pair">
          <article className="soubi-code-card">
            <header>plugin.config.ts</header>
            <pre>
              <code>{`import { defineConfig } from "soubi";

export default defineConfig({
  id: "reviewer",
  version: "1.0.0",
});`}</code>
            </pre>
          </article>
          <article className="soubi-code-card">
            <header>.soubi-out/</header>
            <pre>
              <code>{`claude/.claude-plugin/
codex/.codex-plugin/
gemini/gemini-extension.json
opencode/opencode.json
cursor/.cursor/
copilot/.github/
windsurf/.windsurf/
pi/extension.ts
hermes/.hermes/plugins/
kiro/.kiro/
amp/.amp/plugins/
droid/.factory-plugin/
omp/extension.ts
devin/.devin-plugin/
kimi/kimi.plugin.json
qoder/.qoder/
kilo/.kilo/
mastracode/.mastracode/
grok/.grok/plugins/
antigravity/.agents/plugins/
maki/plugins/
herdr/.herdr/plugins/`}</code>
            </pre>
          </article>
        </div>
      </section>

      <section className="soubi-architecture-section">
        <div className="soubi-section-heading">
          <p className="soubi-eyebrow">One source, twenty-two targets</p>
          <h2>Native artifacts, yours to inspect.</h2>
          <p>
            The capability map makes support explicit. Every adapter emits
            ordinary files you can review, version, install, and remove.
          </p>
        </div>

        <div className="soubi-harness-grid">
          {harnesses.map((harness, index) => (
            <article className="soubi-harness-card" key={harness.name}>
              <span>{String(index + 1).padStart(2, "0")}</span>
              <h3>{harness.name}</h3>
              <code>{harness.output}</code>
            </article>
          ))}
        </div>

        <p className="soubi-architecture-link">
          One harness opting out never blocks the rest.{" "}
          <Link href="/docs/architecture">See the architecture ↗</Link>
        </p>
      </section>

      <section className="soubi-features-section">
        <div className="soubi-section-heading">
          <h2>Everything you need for production agent plugins.</h2>
          <p>
            Start with one instruction file, then add capabilities only when the
            plugin needs them.
          </p>
        </div>

        <div className="soubi-feature-grid">
          {features.map(({ copy, icon: Icon, title }) => (
            <article key={title}>
              <Icon aria-hidden="true" />
              <h3>{title}</h3>
              <p>{copy}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="soubi-cta">
        <Image
          alt=""
          aria-hidden="true"
          height={42}
          src="/soubi.svg"
          width={42}
        />
        <h2>Build your first portable plugin today.</h2>
        <p>One package. One folder. Twenty-two native harnesses.</p>
        <div>
          <Link className="soubi-primary-button" href="/docs">
            Read the docs
          </Link>
          <Link
            className="soubi-secondary-button"
            href="https://github.com/tarkaworks/soubi"
          >
            View on GitHub
          </Link>
        </div>
      </section>

      <footer className="soubi-footer">
        <div>
          <Image
            alt=""
            aria-hidden="true"
            height={18}
            src="/soubi.svg"
            width={18}
          />
          <strong>Soubi</strong>
        </div>
        <p>One plugin definition. Every native harness.</p>
        <nav aria-label="Footer">
          <Link href="/docs">Docs</Link>
          <Link href="/docs/architecture">Architecture</Link>
          <Link href="/docs/harnesses">Harnesses</Link>
          <Link href="https://github.com/tarkaworks/soubi">GitHub</Link>
        </nav>
      </footer>
    </div>
  );
}
