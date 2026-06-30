/**
 * Minimal, dependency-free YAML-frontmatter parser/serializer.
 *
 * Core is zero-dependency by design, so we hand-roll just enough YAML to handle
 * the frontmatter shapes that appear in SKILL.md / AGENTS.md files:
 *   - scalar `key: value` (string / number / boolean / null)
 *   - quoted strings
 *   - inline arrays `key: [a, b, c]`
 *   - block arrays (`- item` lines under a key)
 *
 * Nested maps are intentionally unsupported; authors who need richer structure
 * should keep it in a passthrough asset (e.g. reference.json) instead.
 */

export interface ParsedDocument {
  frontmatter: Record<string, unknown>;
  body: string;
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function parseFrontmatter(source: string): ParsedDocument {
  const match = source.match(FRONTMATTER_RE);
  if (!match) {
    return { frontmatter: {}, body: source };
  }
  const yaml = match[1] ?? "";
  const body = source.slice(match[0].length);
  return { frontmatter: parseSimpleYaml(yaml), body };
}

function parseScalar(raw: string): unknown {
  const v = raw.trim();
  if (v === "") return "";
  if (
    (v.startsWith('"') && v.endsWith('"')) ||
    (v.startsWith("'") && v.endsWith("'"))
  ) {
    return v.slice(1, -1);
  }
  if (v === "true") return true;
  if (v === "false") return false;
  if (v === "null" || v === "~") return null;
  if (/^-?\d+$/.test(v)) return Number.parseInt(v, 10);
  if (/^-?\d*\.\d+$/.test(v)) return Number.parseFloat(v);
  return v;
}

function parseInlineArray(raw: string): unknown[] {
  const inner = raw.trim().slice(1, -1).trim();
  if (inner === "") return [];
  return splitTopLevel(inner).map((part) => parseScalar(part));
}

/** Split on commas not inside quotes/brackets. */
function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let buf = "";
  for (const ch of s) {
    if (quote) {
      buf += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === "[" || ch === "{") depth++;
    if (ch === "]" || ch === "}") depth--;
    if (ch === "," && depth === 0) {
      out.push(buf);
      buf = "";
      continue;
    }
    buf += ch;
  }
  if (buf.trim() !== "") out.push(buf);
  return out;
}

function parseSimpleYaml(yaml: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const lines = yaml.split(/\r?\n/);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (line.trim() === "" || line.trim().startsWith("#")) {
      i++;
      continue;
    }
    const colon = indexOfTopLevelColon(line);
    if (colon === -1) {
      i++;
      continue;
    }
    const key = line.slice(0, colon).trim();
    const rest = line.slice(colon + 1).trim();

    if (rest === "") {
      // Possibly a block array on following indented lines.
      const items: unknown[] = [];
      let j = i + 1;
      while (j < lines.length) {
        const next = lines[j] ?? "";
        const trimmed = next.trim();
        if (trimmed.startsWith("- ")) {
          items.push(parseScalar(trimmed.slice(2)));
          j++;
        } else if (trimmed === "-") {
          items.push("");
          j++;
        } else if (trimmed === "") {
          j++;
          break;
        } else {
          break;
        }
      }
      result[key] = items;
      i = j;
      continue;
    }

    if (rest.startsWith("[") && rest.endsWith("]")) {
      result[key] = parseInlineArray(rest);
    } else {
      result[key] = parseScalar(rest);
    }
    i++;
  }
  return result;
}

function indexOfTopLevelColon(line: string): number {
  let quote: string | null = null;
  for (let k = 0; k < line.length; k++) {
    const ch = line[k];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ":") {
      const next = line[k + 1];
      if (next === undefined || next === " " || next === "\t") return k;
    }
  }
  return -1;
}

/** Serialize a flat frontmatter object back to YAML (for emitted artifacts). */
export function serializeFrontmatter(data: Record<string, unknown>): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`${key}: []`);
      } else if (value.every((v) => typeof v !== "object" || v === null)) {
        lines.push(`${key}:`);
        for (const item of value) lines.push(`  - ${serializeScalar(item)}`);
      } else {
        lines.push(`${key}: ${JSON.stringify(value)}`);
      }
    } else if (value !== null && typeof value === "object") {
      lines.push(`${key}: ${JSON.stringify(value)}`);
    } else {
      lines.push(`${key}: ${serializeScalar(value)}`);
    }
  }
  return lines.join("\n");
}

function serializeScalar(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "boolean" || typeof value === "number") {
    return String(value);
  }
  const s = String(value);
  if (s === "" || /[:#\[\]{}",&*!|>%@`]/.test(s) || /^\s|\s$/.test(s)) {
    return JSON.stringify(s);
  }
  return s;
}

/** Build a full markdown doc with frontmatter + body. */
export function withFrontmatter(
  frontmatter: Record<string, unknown>,
  body: string,
): string {
  const fm = serializeFrontmatter(frontmatter);
  if (fm.trim() === "") return body.endsWith("\n") ? body : body + "\n";
  return `---\n${fm}\n---\n\n${body.replace(/^\n+/, "")}`;
}
