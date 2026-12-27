/**
 * What a person points at on a design's canvas, as a message to a Mate carries it: one attachment
 * above the composer's words ("Hero in Home") and a `<design_context>` block after the words, which every coding agent
 * reads with no tool of ours. The block says the design's folder, each screen or element with its
 * file, lines and source, and where the Mate's server tells how to write a design.
 */
import { folderInWords } from "@t3tools/shared/design/format";
import { countWords, listWords } from "@t3tools/shared/listWords";

import { formatShortcutLabel } from "~/keybindings";

import type { ParsedTerminalContextEntry, TerminalContextSelection } from "~/lib/terminalContext";

import type { ScreenTree } from "@t3tools/shared/design/model";
import { nodeLines, nodeSource } from "@t3tools/shared/design/tree";

import type { CanvasSelection } from "../designSession";
import type { PointedDesign } from "../pointed";

/** A design's name in words: its folder's last segment, `app/design/checkout` is "checkout". */
export const designFolderName = (path: string): string =>
  path.split("/").findLast((segment) => segment.length > 0) ?? path;

/**
 * What a design is called on every surface (its tab, the chat, the list, the panel, a link, an
 * export): the name `design.json` holds, as the person gave it, else its folder's in words.
 */
export const designNameOf = (design: {
  readonly manifest: { readonly name?: string | null | undefined };
  readonly path: string;
}): string => design.manifest.name ?? folderInWords(designFolderName(design.path));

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
    return `${countWords(count, "thing")} in ${first.title}`;
  }
  if (pointed.at.every((entry) => entry.kind === "screen")) {
    return count === 2
      ? listWords(pointed.at.map((entry) => entry.title))
      : countWords(count, "page");
  }
  return `${countWords(count, "thing")} in ${pointed.name ?? designFolderName(pointed.design)}`;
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
const NEW_DESIGN_LINE = /^A new design(?:, (.+))?: nothing is drawn yet\.$/mu;

/** The new design with nothing drawn yet that a pointing's block names, by its name; null for none. */
export function newDesignOf(body: string): { readonly name: string | null } | null {
  const found = NEW_DESIGN_LINE.exec(body);
  return found === null ? null : { name: found[1] ?? null };
}
const GUIDE_LINE_START = "How to write a design, read once: ";
/**
 * What an agent does first with a new design, before it reads anything: the pages' frames, then a
 * short theme that colours them, which need nothing the guide holds but their form. The guide's
 * first steps say the same.
 */
const FRAME_FIRST =
  'Before anything else, in one short write, put up each page you will draw as <page>.html in its folder: `<!doctype html><title>Home</title><meta name="viewport" content="width=1440"><body><section data-name="Hero" class="bg-surface" style="min-height:640px"></section>…</body>` (each block on its ground: bg-paper, bg-surface or bg-brand), its phone screen as <page>-phone.html at 390, nothing else in them. Then theme.css beside them, alone and short: an `@import` of two Google faces, `@theme { --color-*: initial; --color-paper; --color-surface; --color-ink; --color-muted; --color-line; --color-brand; --color-brand-ink; --font-display; --font-body }` in oklch, and `[data-theme="dark"] { … }` for the colours: a ground, an ink, one strong colour and two faces that suit what the pages are for. Then read the guide; then the header and the front page\'s first section, before anything shared.';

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
          FRAME_FIRST,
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
