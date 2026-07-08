export interface ParsedDocument {
  frontmatter: Record<string, unknown>;
  body: string;
}

const FRONTMATTER_RE = /^---\r?\n(?<content>[\s\S]*?)\r?\n---\r?\n?/u;

const parseScalar = function parseScalar(raw: string): unknown {
  const v = raw.trim();
  if (v === "") {
    return "";
  }
  if (
    (v.startsWith('"') && v.endsWith('"')) ||
    (v.startsWith("'") && v.endsWith("'"))
  ) {
    return v.slice(1, -1);
  }
  if (v === "true") {
    return true;
  }
  if (v === "false") {
    return false;
  }
  if (v === "null" || v === "~") {
    return null;
  }
  if (/^-?\d+$/u.test(v)) {
    return Math.trunc(Number(v));
  }
  if (/^-?\d*\.\d+$/u.test(v)) {
    return Number(v);
  }
  return v;
};

const splitTopLevel = function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let buf = "";
  for (const ch of s) {
    if (quote) {
      buf += ch;
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === "[" || ch === "{") {
      depth += 1;
    }
    if (ch === "]" || ch === "}") {
      depth -= 1;
    }
    if (ch === "," && depth === 0) {
      out.push(buf);
      buf = "";
      continue;
    }
    buf += ch;
  }
  if (buf.trim() !== "") {
    out.push(buf);
  }
  return out;
};

const parseInlineArray = function parseInlineArray(raw: string): unknown[] {
  const inner = raw.trim().slice(1, -1).trim();
  if (inner === "") {
    return [];
  }
  return splitTopLevel(inner).map((part) => parseScalar(part));
};

const indexOfTopLevelColon = function indexOfTopLevelColon(
  line: string
): number {
  let quote: string | null = null;
  for (let k = 0; k < line.length; k += 1) {
    const ch = line[k];
    if (quote) {
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ":") {
      const next = line[k + 1];
      if (next === undefined || next === " " || next === "\t") {
        return k;
      }
    }
  }
  return -1;
};

const parseSimpleYaml = function parseSimpleYaml(
  yaml: string
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  const lines = yaml.split(/\r?\n/u);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (line.trim() === "" || line.trim().startsWith("#")) {
      i += 1;
      continue;
    }
    const colon = indexOfTopLevelColon(line);
    if (colon === -1) {
      i += 1;
      continue;
    }
    const key = line.slice(0, colon).trim();
    const rest = line.slice(colon + 1).trim();

    if (rest === "") {
      const items: unknown[] = [];
      let j = i + 1;
      while (j < lines.length) {
        const next = lines[j] ?? "";
        const trimmed = next.trim();
        if (trimmed.startsWith("- ")) {
          items.push(parseScalar(trimmed.slice(2)));
          j += 1;
        } else if (trimmed === "-") {
          items.push("");
          j += 1;
        } else if (trimmed === "") {
          j += 1;
          break;
        } else {
          break;
        }
      }
      result[key] = items;
      i = j;
      continue;
    }

    result[key] =
      rest.startsWith("[") && rest.endsWith("]")
        ? parseInlineArray(rest)
        : parseScalar(rest);
    i += 1;
  }
  return result;
};

export const parseFrontmatter = function parseFrontmatter(
  source: string
): ParsedDocument {
  const match = source.match(FRONTMATTER_RE);
  if (!match) {
    return { body: source, frontmatter: {} };
  }
  const yaml = match.groups?.content ?? "";
  const body = source.slice(match[0].length);
  return { body, frontmatter: parseSimpleYaml(yaml) };
};

const serializeScalar = function serializeScalar(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (typeof value === "boolean" || typeof value === "number") {
    return String(value);
  }
  const s = String(value);
  if (s === "" || /[:#[\]{}",&*!|>%@`]/u.test(s) || /^\s|\s$/u.test(s)) {
    return JSON.stringify(s);
  }
  return s;
};

export const serializeFrontmatter = function serializeFrontmatter(
  data: Record<string, unknown>
): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`${key}: []`);
      } else if (value.every((v) => typeof v !== "object" || v === null)) {
        lines.push(`${key}:`);
        for (const item of value) {
          lines.push(`  - ${serializeScalar(item)}`);
        }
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
};

export const withFrontmatter = function withFrontmatter(
  frontmatter: Record<string, unknown>,
  body: string
): string {
  const fm = serializeFrontmatter(frontmatter);
  if (fm.trim() === "") {
    return body.endsWith("\n") ? body : `${body}\n`;
  }
  return `---\n${fm}\n---\n\n${body.replace(/^\n+/u, "")}`;
};
