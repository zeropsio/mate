/**
 * Where in a design's file an agent's call reads, as the call itself says it: the lines a read
 * takes (Claude's and OpenCode's `offset`/`limit`, an ACP agent's location, a shell's `sed -n` or
 * `head`), the words a search looks for, the element a look at the screen waits on or reads, or the
 * file whole. Nothing is guessed: a call that says none of these reads the file whole. Pure.
 */
import type { Item } from "@t3tools/contracts";

export type ReadPlace =
  | { readonly kind: "lines"; readonly first: number; readonly last: number }
  | { readonly kind: "pattern"; readonly pattern: string }
  | { readonly kind: "selector"; readonly selector: string }
  /** A component's file read: where its page uses it first. */
  | { readonly kind: "part"; readonly part: string }
  /**
   * Where a write that runs will land, by its own words: the texts it replaces, then the names,
   * ids and headings it names, strongest first; the first that stands on the page is the place.
   */
  | { readonly kind: "near"; readonly words: ReadonlyArray<string> }
  | { readonly kind: "whole" };

const WHOLE: ReadPlace = { kind: "whole" };

const record = (value: unknown): Readonly<Record<string, unknown>> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const count = (value: unknown): number | null => {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isSafeInteger(number) && number >= 0 ? number : null;
};

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** What a shell command says it reads of `file`: `sed -n 'a,bp'`, `head -n N`, `grep 'words'`. */
function shellPlace(command: string, file: string): ReadPlace | null {
  const name = escaped(file.split("/").at(-1)!);
  // Each part of a pipeline or a list on its own: only the one that names the file says.
  for (const part of command.split(/&&|\|\||;|\n/u)) {
    if (!new RegExp(`(?:^|[\\s/'"])${name}(?:$|[\\s'"|>])`, "u").test(part)) continue;
    if (/>\s*\S|\bsed\s+-i|\bperl\s+-i/u.test(part)) return null;
    const sed = /\bsed\s+-n\s+['"]?(\d+)(?:,(\d+))?p['"]?/u.exec(part);
    if (sed) return { kind: "lines", first: Number(sed[1]), last: Number(sed[2] ?? sed[1]) };
    const head = /\bhead\s+(?:-n\s*|-)(\d+)/u.exec(part);
    if (head) return { kind: "lines", first: 1, last: Number(head[1]) };
    const grep = /\b(?:grep|rg)\s+(?:-[\w-]+\s+)*(['"])(.+?)\1/u.exec(part);
    if (grep) return { kind: "pattern", pattern: grep[2]! };
    if (/\b(?:cat|less|bat|nl)\b/u.test(part)) return WHOLE;
  }
  return null;
}

/** The last element a look at the screen waits on, presses or reads, by its selector. */
function lookPlace(input: Readonly<Record<string, unknown>>): ReadPlace | null {
  const commands = Array.isArray(input.commands) ? input.commands : [];
  let selector: string | null = null;
  for (const command of commands) {
    if (!Array.isArray(command)) continue;
    const [verb, argument] = command as ReadonlyArray<unknown>;
    if (typeof argument !== "string") continue;
    if (verb === "wait" || verb === "click" || verb === "hover" || verb === "scroll")
      selector = argument;
    else if (verb === "eval")
      for (const found of argument.matchAll(/querySelector(?:All)?\(\s*(['"`])(.+?)\1\s*\)/gu))
        selector = found[2]!;
  }
  return selector === null ? null : { kind: "selector", selector };
}

/** Where the call reads in `file`, a design's file it names; null for a call that reads nothing. */
export function readPlaceOf(item: Extract<Item, { kind: "call" }>, file: string): ReadPlace | null {
  const shows = item.shows ?? {};
  const input = record(shows.input) ?? {};
  if (item.step === "look" || item.step === "mcp" || item.step === "tool") {
    const looked = lookPlace(input);
    if (looked !== null) return looked;
    if (item.step === "look") return WHOLE;
  }
  if (item.step === "read") {
    const first = count(input.offset);
    const length = count(input.limit);
    if (first === null && length === null) return WHOLE;
    const from = Math.max(1, first ?? 1);
    return { kind: "lines", first: from, last: length === null ? from : from + length - 1 };
  }
  if (item.step === "search") {
    const pattern = typeof input.pattern === "string" ? input.pattern : null;
    return pattern === null || pattern === "" ? null : { kind: "pattern", pattern };
  }
  if (item.step === "command") {
    const command =
      typeof shows.command === "string"
        ? shows.command
        : typeof item.input === "string"
          ? item.input
          : "";
    return shellPlace(command, file);
  }
  return null;
}

/** A string literal as a script spells it: its escapes read, so it matches the file's text. */
const unescaped = (text: string): string =>
  text.replace(/\\(n|t|"|'|\\|\/)/gu, (_, char: string) =>
    char === "n" ? "\n" : char === "t" ? "\t" : char,
  );

/** A text and its first line, each long enough to say where: the whole first, as it is exact. */
const andFirstLine = (text: string): ReadonlyArray<string> => {
  const first = text
    .split("\n")
    .find((line) => line.trim().length >= 4)
    ?.trim();
  return [text, ...(first === undefined || first === text ? [] : [first])].filter(
    (one) => one.trim().length >= 4,
  );
};

/** What a sed substitution looks for, as plain text: up to its first sign that is no letter. */
const sedLiteral = (pattern: string): string =>
  (/^(?:\\.|[^.*[\]^$+?(){}|\\])+/u.exec(pattern)?.[0] ?? "").replace(/\\(.)/gu, "$1");

/**
 * Where a call that writes a page will land, as its own words say, while it runs: the texts it
 * replaces (an edit's old text, a script's `.replace('…'`, a `sed s/…/`), then the names, ids and
 * headings its words carry. A call that writes the page whole (a Write, `cat >`) says no place in
 * it: its walk does. Null where its words say none. Which of them stands on the page is the page's
 * to say (`readNode`), never guessed here. Pure.
 */
export function writePlaceOf(item: Extract<Item, { kind: "call" }>): ReadPlace | null {
  const shows = item.shows ?? {};
  const input = record(shows.input) ?? {};
  const words: Array<string> = [];
  const old = typeof input.old_string === "string" ? input.old_string : input.oldString;
  if (typeof old === "string") words.push(...andFirstLine(old));
  for (const edit of Array.isArray(input.edits) ? input.edits : []) {
    const one = record(edit)?.old_string;
    if (typeof one === "string") words.push(...andFirstLine(one));
  }
  if (item.step === "edit" && words.length === 0) return null;
  const command =
    typeof shows.command === "string"
      ? shows.command
      : typeof item.input === "string"
        ? item.input
        : "";
  if (/\bcat\s*>\s*\S+\.html?\b|\btee\s+\S+\.html?\b/u.test(command)) return null;
  for (const found of command.matchAll(/\.replace\(\s*r?('''|"""|'|")([\s\S]+?)(?<!\\)\1\s*,/gu))
    words.push(...andFirstLine(unescaped(found[2]!)));
  for (const found of command.matchAll(/\bsed\s+(?:-\w+\s+)*['"]?s([/|#])((?:\\.|(?!\1).)+)\1/gu)) {
    const literal = sedLiteral(found[2]!);
    if (literal.length >= 4) words.push(literal);
  }
  for (const found of command.matchAll(/\b(data-name|id)=(\\?["'])([^"'\\]{1,80})\2/gu))
    words.push(`${found[1]!}="${found[3]!}"`);
  for (const found of command.matchAll(/<h[1-6]\b[^>]*>([^<]{3,80})</gu))
    words.push(`>${found[1]!.trim()}<`);
  return words.length === 0 ? null : { kind: "near", words: [...new Set(words)] };
}
