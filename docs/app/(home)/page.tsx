import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { CommandPill, LandingExplorer } from "@/components/landing-explorer";

export const metadata: Metadata = {
  description:
    "Author one agent plugin as a folder of files, then compile it into native artifacts for eight coding-agent harnesses.",
  title: "Soubi — The framework for agent plugins",
};

const harnesses = [
  {
    name: "Claude Code",
    output: ".claude-plugin/",
    surface: "skills · agents · hooks",
  },
  {
    name: "Codex",
    output: ".codex-plugin/",
    surface: "skills · prompts · TOML agents",
  },
  {
    name: "Gemini CLI",
    output: "gemini-extension.json",
    surface: "commands · agents · hooks",
  },
  {
    name: "OpenCode",
    output: "opencode.json",
    surface: "plugin callbacks · tools",
  },
  {
    name: "Cursor",
    output: ".cursor/",
    surface: "commands · MCP · rules",
  },
  {
    name: "GitHub Copilot",
    output: ".github/",
    surface: "prompts · agents · hooks",
  },
  {
    name: "Windsurf",
    output: ".windsurf/",
    surface: "skills · workflows · MCP",
  },
  {
    name: "Pi",
    output: "extension.ts",
    surface: "prompts · tools · callbacks",
  },
] as const;

export default function HomePage() {
  return (
    <div className="soubi-landing">
      <section className="soubi-hero">
        <div aria-hidden="true" className="soubi-hero-grid" />
        <div className="soubi-hero-content">
          <div className="soubi-kicker">
            <Image
              alt=""
              aria-hidden="true"
              height={16}
              src="/soubi.svg"
              width={16}
            />
            <span>Open source · Harness native</span>
          </div>
          <h1>
            The framework for
            <br />
            building agent plugins
          </h1>
          <p className="soubi-hero-copy">
            Like Next.js for agent plugins. Author one folder, then compile it
            into the native artifact every coding harness expects.
          </p>
          <div aria-hidden="true" className="soubi-hero-switch">
            <span>Author once</span>
            <i />
            <span>Ship eight</span>
          </div>
          <CommandPill />
        </div>
      </section>

      <section className="soubi-directory-section">
        <div className="soubi-section-heading">
          <p className="soubi-section-index">01 / File based</p>
          <h2>
            Your <span className="soubi-inline-file">plugin/</span> is a
            directory
          </h2>
          <p>
            An <code>AGENTS.md</code> file is enough to begin. Skills, commands,
            subagents, hooks, tools, and assets are optional building blocks you
            add as the plugin grows.
          </p>
        </div>
        <LandingExplorer />
      </section>

      <section className="soubi-output-section">
        <div className="soubi-output-heading">
          <div>
            <p className="soubi-section-index">02 / Native output</p>
            <h2>
              One source.
              <br />
              Eight native outputs.
            </h2>
          </div>
          <p>
            Soubi does not place a compatibility runtime between your plugin and
            the harness. Each adapter emits the manifests, folders, and
            configuration that target loads directly.
          </p>
        </div>

        <div className="soubi-harness-grid">
          {harnesses.map((harness, index) => (
            <article className="soubi-harness-card" key={harness.name}>
              <div className="soubi-harness-card-top">
                <span>{String(index + 1).padStart(2, "0")}</span>
                <i>native</i>
              </div>
              <h3>{harness.name}</h3>
              <code>{harness.output}</code>
              <p>{harness.surface}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="soubi-fallback-section">
        <div className="soubi-fallback-copy">
          <p className="soubi-section-index">03 / Honest compilation</p>
          <h2>Nothing gets lost in translation.</h2>
          <p>
            Every feature-to-harness pair resolves through an explicit support
            tier. Soubi emits a native representation, applies a named fallback,
            drops the feature with a warning, or excludes only that target.
          </p>
          <Link className="soubi-text-link" href="/docs/fallback-tiers">
            Explore fallback tiers <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <div className="soubi-terminal" aria-label="Soubi check output">
          <div className="soubi-terminal-bar">
            <span>soubi check</span>
            <span>diff-river</span>
          </div>
          <div className="soubi-terminal-body">
            <p>
              <span className="soubi-terminal-target">Claude Code</span>
              <span>14 files</span>
            </p>
            <p className="soubi-terminal-degrade">
              ↓ degrade [agent] file gating folded into instructions
            </p>
            <p>
              <span className="soubi-terminal-target">Cursor</span>
              <span>7 files</span>
            </p>
            <p className="soubi-terminal-drop">
              ⚠ drop [hook] no safe native lifecycle mapping
            </p>
            <p>
              <span className="soubi-terminal-target">Pi</span>
              <span>9 files</span>
            </p>
            <p className="soubi-terminal-drop">
              ⚠ drop [mcp] use a Pi MCP bridge extension
            </p>
            <div className="soubi-terminal-summary">
              <span>8 built</span>
              <span>0 excluded</span>
              <span>46 explicit fallbacks</span>
            </div>
          </div>
        </div>
      </section>

      <section className="soubi-cta">
        <Image
          alt=""
          aria-hidden="true"
          height={44}
          src="/soubi.svg"
          width={44}
        />
        <p className="soubi-section-index">Build once. Meet agents anywhere.</p>
        <h2>Ship your first portable plugin today.</h2>
        <div className="soubi-cta-actions">
          <Link className="soubi-primary-button" href="/docs/getting-started">
            Get started
          </Link>
          <Link className="soubi-secondary-button" href="/docs">
            Read the docs
          </Link>
        </div>
      </section>

      <footer className="soubi-footer">
        <div className="soubi-footer-brand">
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
        <div>
          <Link href="/docs">Docs</Link>
          <Link href="https://github.com/tarkaworks/soubi">GitHub</Link>
        </div>
      </footer>
    </div>
  );
}
