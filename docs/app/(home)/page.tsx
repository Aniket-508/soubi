import Link from "next/link";

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <p className="mb-3 text-sm font-medium uppercase tracking-widest text-fd-muted-foreground">
        Next.js for agent plugins
      </p>
      <h1 className="mb-4 max-w-2xl text-4xl font-bold tracking-tight sm:text-5xl">
        Author once. Compile to every harness.
      </h1>
      <p className="mb-8 max-w-xl text-fd-muted-foreground">
        Soubi turns a folder of files into native, installable plugins for
        Claude Code, Codex CLI, OpenCode, and more — with explicit, per-feature
        fallback semantics when a target can&apos;t represent something.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/docs"
          className="rounded-lg bg-fd-primary px-5 py-2.5 font-medium text-fd-primary-foreground transition-opacity hover:opacity-90"
        >
          Read the docs
        </Link>
        <Link
          href="/docs/getting-started"
          className="rounded-lg border border-fd-border px-5 py-2.5 font-medium transition-colors hover:bg-fd-accent"
        >
          Quick start
        </Link>
      </div>
      <pre className="mt-10 rounded-lg border border-fd-border bg-fd-card px-5 py-3 text-sm text-fd-card-foreground">
        <code>pnpm soubi build --cwd ./my-plugin</code>
      </pre>
    </main>
  );
}
