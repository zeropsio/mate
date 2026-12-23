/**
 * What a person points at on a design's canvas, as a message to a Mate carries it: one chip in the
 * composer ("Hero in Home") and a `<design_context>` block after the words, which every coding agent
 * reads with no tool of ours. The block says the design's folder, each screen or element with its
 * file, lines and source, and where the Mate's server tells how to write a design.
 */
import { countWords, listWords } from "@t3tools/shared/listWords";

import { formatShortcutLabel } from "~/keybindings";

import {
  insertInlineTerminalContextPlaceholder,
  type ParsedTerminalContextEntry,
  type TerminalContextDraft,
  type TerminalContextSelection,
} from "~/lib/terminalContext";

import type { ScreenTree } from "@t3tools/shared/design/model";
import { nodeLines, nodeSource } from "@t3tools/shared/design/tree";

import type { CanvasSelection } from "../designSession";
import type { PointedDesign } from "../pointed";

/** A design's name in words: its folder's last segment, `app/design/checkout` is "checkout". */
export const designFolderName = (path: string): string =>
  path.split("/").findLast((segment) => segment.length > 0) ?? path;

type Pointed = PointedDesign["at"][number];

/** Ask {Mate}'s keys from the canvas, as Search's are said on this platform: ⌘K, Ctrl+K. */
export const ASK_KEYS = formatShortcutLabel({
  key: "k",
  modKey: true,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
});

/** The most of an element's source a message carries: the agent has the file for the rest. */
const SOURCE_LINES = 40;
const SOURCE_CHARS = 2400;

function cutSource(source: string): string {
  const lines = source.split("\n");
  const kept = lines.slice(0, SOURCE_LINES).join("\n").slice(0, SOURCE_CHARS);
  return kept.length === source.length ? source : `${kept}\n…`;
}

/** What is selected on the canvas, as a message carries it; null when nothing is. */
export function pointedBy(
  design: string,
  selection: CanvasSelection,
  read: (
    screen: string,
  ) => { readonly text: string; readonly tree: ScreenTree; readonly name: string } | null,
): PointedDesign | null {
  const screens = selection.kind === "screens" ? selection.screens : [];
  const nodes = selection.kind === "nodes" ? selection.nodes : [];
  const at: Pointed[] = screens.flatMap((file) => {
    const screen = read(file);
    return screen === null ? [] : [{ kind: "screen", file, title: screen.name }];
  });
  if (selection.kind === "nodes") {
    const screen = read(selection.screen);
    for (const id of nodes) {
      const node = screen?.tree.nodes.get(id);
      if (screen === null || node === undefined) continue;
      at.push({
        kind: "element",
        file: selection.screen,
        title: screen.name,
        label: node.label,
        lines: nodeLines(screen.text, screen.tree, id),
        source: cutSource(nodeSource(screen.text, screen.tree, id)),
      });
    }
  }
  return at.length === 0 ? null : { design, at };
}

/** What the chip says: the one thing pointed at, or how many, and where. */
function pointedLabel(pointed: PointedDesign): string {
  if (pointed.note !== undefined) {
    const on = pointed.at[0];
    if (on === undefined) return "Note";
    return `Note on ${on.kind === "element" ? on.label : on.title}`;
  }
  const [first, ...rest] = pointed.at;
  if (first === undefined) return pointed.name ?? designFolderName(pointed.design);
  if (rest.length === 0) {
    return first.kind === "element" ? `${first.label} in ${first.title}` : first.title;
  }
  const screens = new Set(pointed.at.map((entry) => entry.file));
  const count = pointed.at.length;
  if (pointed.at.every((entry) => entry.kind === "element") && screens.size === 1) {
    return `${countWords(count, "element")} in ${first.title}`;
  }
  if (pointed.at.every((entry) => entry.kind === "screen")) {
    return count === 2
      ? listWords(pointed.at.map((entry) => entry.title))
      : countWords(count, "screen");
  }
  return `${countWords(count, "thing")} in ${designFolderName(pointed.design)}`;
}

const linesWords = ([first, last]: readonly [number, number]): string =>
  first === last ? `line ${String(first)}` : `lines ${String(first)}-${String(last)}`;

/** The mention the chip becomes in the words the agent reads: `@checkout/home.html:12-30`. */
function pointedToken(pointed: PointedDesign): string {
  const name = designFolderName(pointed.design);
  const [only, ...rest] = pointed.at;
  if (pointed.note !== undefined) return `${name}/design.json`;
  if (only === undefined || rest.length > 0) return name;
  if (only.kind !== "element") return `${name}/${only.file}`;
  const [first, last] = only.lines;
  return `${name}/${only.file}:${String(first)}${first === last ? "" : `-${String(last)}`}`;
}

function pointedLines(entry: Pointed): string[] {
  if (entry.kind === "screen") return [`Screen "${entry.title}": ${entry.file}`];
  if (entry.kind === "component") return [`Component "${entry.title}": ${entry.file}`];
  return [
    `"${entry.label}" in ${entry.file}, ${linesWords(entry.lines)}:`,
    ...entry.source.split("\n").map((line) => `  ${line}`),
  ];
}

const DESIGN_LINE = /^Design: (.+)$/;
const GUIDE_LINE_START = "How to write a design, read once: ";

/**
 * The chip's contents for the composer. `guide` is the guide's address, as the design list gives it; without
 * it the block says nothing of where the guide stands.
 */
export function pointingContext(
  pointed: PointedDesign,
  guide: string | null,
): TerminalContextSelection {
  const text = [
    `Design: ${pointed.design}`,
    ...(pointed.fresh === true
      ? [
          `A new design${pointed.name === undefined ? "" : `, ${pointed.name}`}: nothing is drawn yet.`,
        ]
      : []),
    ...(pointed.note === undefined
      ? []
      : [
          `Note ${pointed.note.id} in design.json, by ${pointed.note.by}:`,
          ...pointed.note.text.split("\n").map((line) => `  ${line}`),
          ...(pointed.at.length > 0 ? ["It is pinned to:"] : []),
        ]),
    ...pointed.at.flatMap(pointedLines),
    ...(pointed.forMate === undefined ? [] : [pointed.forMate]),
    ...(guide === null ? [] : [`${GUIDE_LINE_START}${guide}`]),
  ].join("\n");
  return {
    kind: "design",
    terminalId: `design:${pointed.design}`,
    terminalLabel: pointedLabel(pointed),
    token: pointedToken(pointed),
    lineStart: 1,
    lineEnd: text.split("\n").length,
    text,
  };
}

/** The same pointing, so a chip is not redrawn when the canvas says it again. */
export const pointingKey = (pointed: PointedDesign | null): string =>
  pointed === null ? "" : JSON.stringify(pointed);

/** What a sent chip shows when pressed: its design, and the first screen or element in it. */
export interface PointedPlace {
  readonly design: string;
  readonly file: string | null;
  readonly lines: readonly [number, number] | null;
}

const SCREEN_LINE = /^(?:Screen|Component) ".*": (.+)$/;
const ELEMENT_LINE = /^".*" in (.+), lines? (\d+)(?:-(\d+))?:$/;

/** Reads a sent design chip's block back; null for a block this did not write. */
export function pointedPlace(entry: ParsedTerminalContextEntry): PointedPlace | null {
  if (entry.kind !== "design") return null;
  const lines = entry.body.split("\n");
  const design = DESIGN_LINE.exec(lines[0] ?? "")?.[1];
  if (design === undefined) return null;
  for (const line of lines.slice(1)) {
    const screen = SCREEN_LINE.exec(line);
    if (screen) return { design, file: screen[1]!, lines: null };
    const element = ELEMENT_LINE.exec(line);
    if (element) {
      const first = Number(element[2]);
      return { design, file: element[1]!, lines: [first, Number(element[3] ?? element[2])] };
    }
  }
  return { design, file: null, lines: null };
}

/** How the composer's one design chip follows the canvas. */
export type DesignChipChange =
  | { readonly kind: "none" }
  | { readonly kind: "remove"; readonly contextId: string }
  /** Every context as it stands, the design chip's changed in its place. */
  | { readonly kind: "replace"; readonly contexts: ReadonlyArray<TerminalContextDraft> }
  | {
      readonly kind: "insert";
      readonly prompt: string;
      readonly cursor: number;
      readonly index: number;
    };

/**
 * The chip for what the canvas points at now: the one standing is changed in place, a new one goes
 * after the words, and nothing pointed at takes it away.
 */
export function designChipChange(
  prompt: string,
  contexts: ReadonlyArray<TerminalContextDraft>,
  selection: TerminalContextSelection | null,
): DesignChipChange {
  const standing = contexts.find((context) => context.kind === "design");
  if (selection === null) {
    return standing === undefined ? { kind: "none" } : { kind: "remove", contextId: standing.id };
  }
  if (standing !== undefined) {
    return {
      kind: "replace",
      contexts: contexts.map((context) =>
        context === standing ? { ...standing, ...selection } : context,
      ),
    };
  }
  const insertion = insertInlineTerminalContextPlaceholder(prompt, prompt.length);
  return {
    kind: "insert",
    prompt: insertion.prompt,
    cursor: insertion.cursor,
    index: insertion.contextIndex,
  };
}
