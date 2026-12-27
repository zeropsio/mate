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
