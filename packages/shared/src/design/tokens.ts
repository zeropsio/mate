/** The variables of `theme.css`: read with their value per theme, written back in place. */
import type { DesignToken, TokenKind } from "./model.ts";
import { isColorValue } from "./utilities.ts";

/** A rule of the file whose declarations are variables: a theme's, or the base's (`@theme`, `:root`). */
interface Block {
  /** null: the base. */
  readonly theme: string | null;
  /** The bytes from the rule's line start to its closing brace, and its body inside the braces. */
  readonly start: number;
  readonly open: number;
  readonly close: number;
}

interface Declaration {
  readonly name: string;
  /** From the name to the end of its `;` (or of its value, when the last one has none). */
  readonly from: number;
  readonly to: number;
  readonly value: readonly [number, number];
}

const BASE = /^(?:@theme(?:\s+[\w\s()-]*)?|:root|html)$/;
const THEMED = /^(?::root|html)?\[data-theme\s*=\s*(["']?)([\w-]+)\1\s*\]$/;

/** The rules at the file's top level, comments and strings skipped. */
const blocks = (text: string): Block[] => {
  const out: Block[] = [];
  let depth = 0;
  let statement = 0;
  let open = -1;
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!;
    if (char === "/" && text[index + 1] === "*") {
      const end = text.indexOf("*/", index + 2);
      index = end < 0 ? text.length : end + 1;
      continue;
    }
    if (char === '"' || char === "'") {
      let end = index + 1;
      while (end < text.length && text[end] !== char) end += text[end] === "\\" ? 2 : 1;
      index = end;
      continue;
    }
    if (char === "{") {
      if (depth === 0) open = index;
      depth++;
    } else if (char === "}") {
      depth = Math.max(0, depth - 1);
      if (depth === 0 && open >= 0) {
        const prelude = stripComments(text.slice(statement, open)).trim().replace(/\s+/g, " ");
        const themed = prelude
          .split(",")
          .map((selector) => THEMED.exec(selector.trim())?.[2] ?? null);
        const theme = BASE.test(prelude)
          ? null
          : themed.length > 0 && themed.every((name) => name !== null && name === themed[0])
            ? themed[0]!
            : undefined;
        if (theme !== undefined) {
          out.push({
            theme,
            start:
              statement +
              (text.slice(statement, open).length - text.slice(statement, open).trimStart().length),
            open,
            close: index,
          });
        }
        open = -1;
        statement = index + 1;
      }
    } else if (char === ";" && depth === 0) {
      statement = index + 1;
    }
  }
  return out;
};

const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");

/** The variables a rule declares, in order; `--color-*: initial` resets a namespace and is no variable. */
const declarations = (text: string, block: Block): Declaration[] => {
  const out: Declaration[] = [];
  const body = text.slice(block.open + 1, block.close);
  const pattern = /(--[\w-]+(?:-\*)?)\s*:/g;
  let depth = 0;
  let index = 0;
  while (index < body.length) {
    const char = body[index]!;
    if (char === "/" && body[index + 1] === "*") {
      const end = body.indexOf("*/", index + 2);
      index = end < 0 ? body.length : end + 2;
      continue;
    }
    if (char === "{") depth++;
    if (char === "}") depth--;
    if (
      depth === 0 &&
      char === "-" &&
      body[index + 1] === "-" &&
      (index === 0 || /[\s;{]/.test(body[index - 1]!))
    ) {
      pattern.lastIndex = index;
      const match = pattern.exec(body);
      if (match && match.index === index) {
        const valueFrom = index + match[0].length;
        let end = valueFrom;
        let nested = 0;
        while (end < body.length && !(nested === 0 && body[end] === ";")) {
          if (body[end] === "(") nested++;
          if (body[end] === ")") nested--;
          end++;
        }
        const raw = body.slice(valueFrom, end);
        const lead = raw.length - raw.trimStart().length;
        const value: [number, number] = [valueFrom + lead, valueFrom + raw.trimEnd().length];
        const offset = block.open + 1;
        if (!match[1]!.endsWith("*")) {
          out.push({
            name: match[1]!,
            from: offset + index,
            to: offset + Math.min(body.length, end + 1),
            value: [offset + value[0], offset + value[1]],
          });
        }
        index = end + 1;
        continue;
      }
    }
    index++;
  }
  return out;
};

const kindOf = (name: string, value: string): TokenKind => {
  if (name.startsWith("--color-")) return "color";
  if (name.startsWith("--font-weight-")) return "number";
  if (name.startsWith("--font-")) return "font";
  if (
    /^--(?:spacing|radius|text|container|breakpoint|tracking|blur)(?:-|$)/.test(name) &&
    !name.includes("--", 2)
  ) {
    return "length";
  }
  const trimmed = value.trim();
  if (isColorValue(trimmed)) return "color";
  if (
    /^-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|%|vh|vw|vmin|vmax|ch|ex|pt)$/.test(trimmed) ||
    trimmed.startsWith("calc(")
  )
    return "length";
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) return "number";
  if (/,|^(?:serif|sans-serif|monospace|system-ui|ui-[a-z-]+)$/.test(trimmed)) return "font";
  return "other";
};

export const readTokens = (
  theme: string,
): {
  readonly tokens: ReadonlyArray<DesignToken>;
  /** `dark` for `[data-theme="dark"]`, in the file's order. The unnamed base is not listed. */
  readonly themes: ReadonlyArray<string>;
} => {
  const found = new Map<string, { base: string | null; themes: Record<string, string> }>();
  const themes: string[] = [];
  for (const block of blocks(theme)) {
    if (block.theme !== null && !themes.includes(block.theme)) themes.push(block.theme);
    for (const declaration of declarations(theme, block)) {
      const value = theme.slice(...declaration.value);
      const entry = found.get(declaration.name) ?? { base: null, themes: {} };
      if (block.theme === null) entry.base = value;
      else entry.themes[block.theme] = value;
      found.set(declaration.name, entry);
    }
  }
  return {
    tokens: [...found].map(([name, entry]) => {
      const value = entry.base ?? Object.values(entry.themes)[0] ?? "";
      return { name, kind: kindOf(name, value), value: entry.base ?? "", themes: entry.themes };
    }),
    themes,
  };
};

const lineStart = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1;
const indentOf = (text: string, at: number) => /^[ \t]*/.exec(text.slice(lineStart(text, at)))![0];

const newBlock = (text: string, theme: string | null, body: string) => {
  const selector = theme === null ? "@theme" : `[data-theme="${theme}"]`;
  const separator =
    text === "" ? "" : text.endsWith("\n\n") ? "" : text.endsWith("\n") ? "\n" : "\n\n";
  return `${text}${separator}${selector} {\n${body}}\n`;
};

/** `theme` null sets the base value; `value` null removes the variable there. */
export const setToken = (
  text: string,
  change: { readonly name: string; readonly theme: string | null; readonly value: string | null },
): string => {
  const block = blocks(text).find((candidate) => candidate.theme === change.theme);
  if (!block) {
    return change.value === null
      ? text
      : newBlock(text, change.theme, `  ${change.name}: ${change.value};\n`);
  }
  const own = declarations(text, block);
  const existing = own.findLast((declaration) => declaration.name === change.name);
  if (existing && change.value !== null) {
    return text.slice(0, existing.value[0]) + change.value + text.slice(existing.value[1]);
  }
  if (existing) {
    const start = lineStart(text, existing.from);
    const after = text.indexOf("\n", existing.to);
    // A comment after it on its line goes with it.
    const rest = text
      .slice(existing.to, after < 0 ? text.length : after)
      .replace(/\/\*[\s\S]*?\*\//g, "");
    const ownLine = /^[ \t]*$/.test(text.slice(start, existing.from)) && /^[ \t]*$/.test(rest);
    if (ownLine) return text.slice(0, start) + text.slice(after < 0 ? text.length : after + 1);
    let from = existing.from;
    while (from > block.open + 1 && /[ \t]/.test(text[from - 1]!)) from--;
    return text.slice(0, from) + text.slice(existing.to);
  }
  if (change.value === null) return text;
  const declaration = `${change.name}: ${change.value};`;
  const last = own.at(-1);
  if (last) {
    const indent = indentOf(text, last.from);
    const onOwnLine = /^[ \t]*$/.test(text.slice(lineStart(text, last.from), last.from));
    return onOwnLine
      ? `${text.slice(0, last.to)}\n${indent}${declaration}${text.slice(last.to)}`
      : `${text.slice(0, last.to)} ${declaration}${text.slice(last.to)}`;
  }
  const inner = text.slice(block.open + 1, block.close);
  const blockIndent = indentOf(text, block.start);
  if (inner.trim() === "") {
    return `${text.slice(0, block.open + 1)}\n${blockIndent}  ${declaration}\n${blockIndent}${text.slice(block.close)}`;
  }
  return `${text.slice(0, block.open + 1)}\n${blockIndent}  ${declaration}${text.slice(block.open + 1)}`;
};

export const addTheme = (text: string, theme: string): string =>
  blocks(text).some((block) => block.theme === theme) ? text : newBlock(text, theme, "");

export const removeTheme = (text: string, theme: string): string => {
  let out = text;
  for (const block of blocks(text)
    .filter((candidate) => candidate.theme === theme)
    .toSorted((a, b) => b.start - a.start)) {
    let from = lineStart(out, block.start);
    let to = out.indexOf("\n", block.close);
    to = to < 0 ? out.length : to + 1;
    // The blank line that set it apart goes with it.
    if (from >= 2 && out.slice(from - 2, from) === "\n\n") from--;
    else if (to < out.length && out[to] === "\n" && from === 0) to++;
    out = out.slice(0, from) + out.slice(to);
  }
  return out;
};
