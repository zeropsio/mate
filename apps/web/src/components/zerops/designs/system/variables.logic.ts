/**
 * The design's variables as a person runs them: grouped by kind, named in words, and every change
 * one change of the design's files (a rename and a delete reach every file that uses the variable).
 */
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import type { DesignText, DesignToken, TokenKind } from "@t3tools/shared/design/model";
import {
  addTheme,
  inlineToken,
  readTokens,
  renameToken,
  setToken,
  tokenUses,
} from "@t3tools/shared/design/tokens";

import type { FileChange } from "../designSession";

/** How the Add menu says each kind: "A colour", "An on/off". */
export const NEW_WORDS: Readonly<Record<TokenKind, string>> = {
  color: "A colour",
  length: "A size",
  font: "A font",
  number: "A number",
  word: "A word",
  switch: "An on/off",
  other: "Another value",
};

export const KIND_ORDER: ReadonlyArray<{ readonly kind: TokenKind; readonly label: string }> = [
  { kind: "color", label: "Colours" },
  { kind: "length", label: "Sizes" },
  { kind: "font", label: "Fonts" },
  { kind: "number", label: "Numbers" },
  { kind: "word", label: "Words" },
  { kind: "switch", label: "On or off" },
  { kind: "other", label: "Other" },
];

/** What a new variable of each kind is called and starts as. */
const NEW_VARIABLE: Readonly<
  Record<TokenKind, { readonly prefix: string; readonly value: string }>
> = {
  color: { prefix: "--color-new", value: "#888888" },
  length: { prefix: "--spacing-new", value: "16px" },
  font: { prefix: "--font-new", value: "Inter, sans-serif" },
  number: { prefix: "--number-new", value: "1" },
  word: { prefix: "--word-new", value: '"Word"' },
  switch: { prefix: "--show-new", value: "1" },
  other: { prefix: "--new", value: "none" },
};

export function groupedTokens(tokens: ReadonlyArray<DesignToken>): ReadonlyArray<{
  readonly kind: TokenKind;
  readonly label: string;
  readonly tokens: ReadonlyArray<DesignToken>;
}> {
  return KIND_ORDER.map(({ kind, label }) => ({
    kind,
    label,
    tokens: tokens.filter((token) => token.kind === kind),
  })).filter((group) => group.tokens.length > 0);
}

/**
 * A variable's name as a person reads it: `--color-brand-ink` → `brand ink`. A colour's and a
 * font's group says what they are; a size keeps its kind (`radius card`, `spacing section`).
 */
export function variableWords(name: string): string {
  const bare = name.replace(/^--/u, "");
  const known = /^(?:color|font)-(.+)$/u.exec(bare);
  return (known?.[1] ?? bare).replaceAll("-", " ");
}

/** The name typed for a variable, as CSS writes it: `brand ink` in the colours → `--color-brand-ink`. */
export function variableName(typed: string, like: string): string | null {
  const slug = typed
    .trim()
    .toLowerCase()
    .replace(/^--/u, "")
    .replace(/[^a-z0-9-]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  if (slug === "") return null;
  const namespace = /^--(color|font|text|spacing|radius|shadow|tracking|leading)-/u.exec(like)?.[1];
  if (namespace !== undefined && !slug.startsWith(`${namespace}-`)) return `--${namespace}-${slug}`;
  return `--${slug}`;
}

export function newVariable(
  kind: TokenKind,
  tokens: ReadonlyArray<DesignToken>,
): { readonly name: string; readonly value: string } {
  const { prefix, value } = NEW_VARIABLE[kind];
  const taken = new Set(tokens.map((token) => token.name));
  if (!taken.has(prefix)) return { name: prefix, value };
  for (let n = 2; ; n += 1)
    if (!taken.has(`${prefix}-${n}`)) return { name: `${prefix}-${n}`, value };
}

const themeChange = (apply: (text: string) => string, refused: string): FileChange => ({
  file: THEME_FILE,
  apply: (text) => apply(text ?? ""),
  refused,
});

/** A variable's value in one theme (null: the base); an empty one takes a theme's own value away. */
export const valueChange = (name: string, theme: string | null, value: string | null): FileChange =>
  themeChange(
    (text) => setToken(text, { name, theme, value: value?.trim() === "" ? null : value }),
    "The theme could not be saved.",
  );

/** The design's text files that use a variable, with how many times. */
export function variableUses(
  name: string,
  files: ReadonlyMap<string, DesignText>,
): ReadonlyArray<{ readonly file: string; readonly count: number }> {
  return [...files.values()].flatMap((file) => {
    if (file.file === THEME_FILE || designFileKind(file.file) === "manifest") return [];
    const count = tokenUses(file.text, name);
    return count === 0 ? [] : [{ file: file.file, count }];
  });
}

/** A variable renamed in `theme.css` and in every file that uses it: one change. */
export function renameChanges(
  from: string,
  to: string,
  files: ReadonlyMap<string, DesignText>,
): ReadonlyArray<FileChange> {
  return [...files.values()].flatMap((file) =>
    designFileKind(file.file) === "manifest" || renameToken(file.text, from, to) === file.text
      ? []
      : [
          {
            file: file.file,
            apply: (text: string | null) =>
              text === null ? undefined : renameToken(text, from, to),
            refused: `A screen that used ${variableWords(from)} is gone, so it could not follow.`,
          },
        ],
  );
}

/**
 * A variable deleted: its every declaration goes, and every use keeps the value it showed in the
 * base theme (`bg-brand` → `bg-[#2f6f4f]`).
 */
export function deleteChanges(
  token: DesignToken,
  files: ReadonlyMap<string, DesignText>,
): ReadonlyArray<FileChange> {
  const value = token.value !== "" ? token.value : (Object.values(token.themes)[0] ?? "");
  return [
    themeChange((text) => {
      let out = inlineToken(text, token.name, value);
      for (const theme of [null, ...readTokens(text).themes]) {
        out = setToken(out, { name: token.name, theme, value: null });
      }
      return out;
    }, "The theme could not be saved."),
    ...variableUses(token.name, files).map(({ file }) => ({
      file,
      apply: (text: string | null) =>
        text === null ? undefined : inlineToken(text, token.name, value),
      refused: `A screen that used ${variableWords(token.name)} is gone, so it kept nothing.`,
    })),
  ];
}

/** A new theme, every variable starting as it stands in `from` (null: the base). */
export function themeFrom(
  theme: string,
  from: string | null,
  tokens: ReadonlyArray<DesignToken>,
): FileChange {
  return themeChange((text) => {
    let out = addTheme(text, theme);
    for (const token of tokens) {
      const value = (from === null ? null : token.themes[from]) ?? token.value;
      if (value !== "") out = setToken(out, { name: token.name, theme, value });
    }
    return out;
  }, `A theme named ${theme} was made meanwhile.`);
}

/** A theme's name as the file writes it: `night blue` → `night-blue`. */
export const themeName = (typed: string): string | null => {
  const slug = typed
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  return slug === "" ? null : slug;
};

/**
 * A library's variable made the design's own: its values, in the base and each theme the design
 * shows, written into the design's `theme.css`, whose own value wins from then on.
 */
export function takenInVariable(
  token: DesignToken,
  columns: ReadonlyArray<string | null>,
): ReadonlyArray<FileChange> {
  return [
    themeChange((text) => {
      let out = text;
      for (const theme of columns) {
        const value = theme === null ? token.value : token.themes[theme];
        if (value !== undefined && value !== "")
          out = setToken(out, { name: token.name, theme, value });
      }
      return out;
    }, "The theme could not be saved."),
  ];
}
