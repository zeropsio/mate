/**
 * A loose thing (`looseThingOf`) is one thing to the person, though it is written as a page holding
 * it: an edit of the thing that moves it within its page moves the page, one that sizes it sizes
 * the page, and a copy it makes there stands loose as a page of its own. All of it in the edit's
 * own change, so one undo takes it back whole.
 */
import { applyEdit } from "@t3tools/shared/design/edit";
import {
  MANIFEST_FILE,
  readManifest,
  THEME_FILE,
  writeManifest,
} from "@t3tools/shared/design/format";
import { looseThingOf, writtenBox } from "@t3tools/shared/design/loose";
import { keepsPaper, pageScheme, pageTheme } from "../stage/ground";
import type { NodeId, Point, ScreenEdit } from "@t3tools/shared/design/model";
import { copyName } from "@t3tools/shared/design/naming";
import { holdsWords, readScreen } from "@t3tools/shared/design/tree";

import type { CanvasSelection, DesignSession, FileChange } from "../designSession";
import { madeMeanwhileLine } from "../people/clashLines";

export interface LooseFollow {
  /** Edits of the page after the edit's own, named in the page they leave. */
  readonly edits: ReadonlyArray<ScreenEdit>;
  /** The design's places, and the pages its copies stand on. */
  readonly files: ReadonlyArray<FileChange>;
  /** What is chosen after it: the copies, each on its page; null keeps what the edit chose. */
  readonly chosen: CanvasSelection | null;
}

/**
 * What else an edit of a loose page changes so its thing stays one loose thing: null where the page
 * is no loose thing, or the edit leaves it one, or says its place in a way only the page reads.
 */
export function looseFollow(
  session: DesignSession,
  screen: string,
  edits: ReadonlyArray<ScreenEdit>,
  /** Where the page stands on the canvas now. */
  place: Point | null,
): LooseFollow | null {
  const theme = session.files.get(THEME_FILE)?.text ?? null;
  const tree = session.tree(screen);
  const current = session.files.get(screen)?.text;
  if (!tree || current === undefined || !place || looseThingOf(tree, theme) === null) return null;
  let text = current;
  for (const edit of edits) {
    const next = applyEdit(text, edit, theme);
    if (!next) return null;
    text = next.text;
  }
  const after = readScreen(text);
  const [thing, ...copies] = after.nodes.get(after.body)?.children ?? [];
  const own = thing === undefined ? null : writtenBox(after, thing, theme);
  const copied = copies.map((copy) => writtenBox(after, copy, theme));
  if (thing === undefined || own === null || copied.some((box) => box === null)) return null;
  const width = own.width ?? after.head.width;
  const height = own.height ?? after.head.height;
  const moved = own.x !== 0 || own.y !== 0;
  const sized = width !== after.head.width || height !== after.head.height;
  if (!moved && !sized && copies.length === 0) return null;

  const corner = { left: "0px", top: "0px" };
  const pageEdits: ScreenEdit[] = [
    ...(moved ? [{ kind: "style" as const, nodes: [thing], set: corner }] : []),
    ...(copies.length > 0 ? [{ kind: "remove" as const, nodes: copies }] : []),
    ...(sized ? [{ kind: "head" as const, width, height }] : []),
  ];
  const places = new Map<string, Point>();
  if (moved) places.set(screen, { x: Math.round(place.x + own.x), y: Math.round(place.y + own.y) });

  // Each copy: the page as it stands after the edit, holding that copy alone at its corner.
  const titles = new Set(
    session.screens.map((each) => session.tree(each)?.head.title ?? each.replace(/\.html?$/u, "")),
  );
  const taken = new Set(session.files.keys());
  const made = new Map<string, string>();
  const chosen: Array<{ screen: string; nodes: ReadonlyArray<NodeId> }> = [];
  for (const [at, copy] of copies.entries()) {
    const box = copied[at]!;
    const others = [thing, ...copies.filter((each) => each !== copy)];
    const alone = applyEdit(text, { kind: "remove", nodes: others }, theme);
    const kept = alone && readScreen(alone.text);
    const node = kept?.nodes.get(kept.body)?.children[0];
    const named = copyName(after.head.title, titles);
    titles.add(named);
    const cornered =
      alone && node !== undefined
        ? applyEdit(alone.text, { kind: "style", nodes: [node], set: corner }, theme)
        : null;
    const page = cornered
      ? applyEdit(
          cornered.text,
          {
            kind: "head",
            title: named,
            width: box.width ?? width,
            height: box.height ?? height,
          },
          theme,
        )
      : null;
    if (!page || node === undefined) return null;
    const file = session.newScreenFile(named, taken);
    taken.add(file);
    made.set(file, page.text);
    places.set(file, { x: Math.round(place.x + box.x), y: Math.round(place.y + box.y) });
    chosen.push({ screen: file, nodes: [node] });
  }
  const files: FileChange[] = [...made].map(([file, page]) => ({
    file,
    apply: (now) => (now === null ? page : undefined),
    refused: madeMeanwhileLine(session.files, file, page),
  }));
  if (places.size > 0)
    files.push({
      file: MANIFEST_FILE,
      apply: (now) => {
        const manifest = readManifest(now);
        return writeManifest(
          now,
          session.standStill(
            manifest,
            {
              ...manifest,
              places: { ...manifest.places, ...Object.fromEntries(places) },
              // A page given a place leaves its row.
              rows: Object.fromEntries(
                Object.entries(manifest.rows).filter(([file]) => !places.has(file)),
              ),
            },
            made,
          ),
        );
      },
      refused: "The design's places could not be saved.",
    });
  const [first, ...also] = chosen;
  // Without copies the thing stays chosen, as it was: a page's size set chooses nothing else.
  const held = session.selection.kind === "nodes" && session.selection.screen === screen;
  return {
    edits: pageEdits,
    files,
    chosen:
      first !== undefined
        ? { kind: "nodes", ...first, ...(also.length > 0 ? { also } : {}) }
        : held
          ? { kind: "nodes", screen, nodes: [thing] }
          : null,
  };
}

/** The page whose loose thing is all that is chosen, or null. */
export function loosePageOf(
  session: DesignSession,
  chosen: { readonly screen: string; readonly nodes: ReadonlyArray<NodeId> } | null,
): string | null {
  const tree = chosen && chosen.nodes.length === 1 ? session.tree(chosen.screen) : null;
  const theme = session.files.get(THEME_FILE)?.text ?? null;
  return tree && looseThingOf(tree, theme) === chosen!.nodes[0] ? chosen!.screen : null;
}

/**
 * The pages of the loose things chosen, where every chosen thing is a loose thing alone (one, or
 * several chosen together across their pages); null otherwise. They move, copy and go as pages.
 */
export function loosePagesChosen(session: DesignSession): ReadonlyArray<string> | null {
  const { selection } = session;
  if (selection.kind !== "nodes") return null;
  const chosen = [selection, ...(selection.also ?? [])];
  const pages = chosen.map((one) => loosePageOf(session, one));
  return pages.every((page) => page !== null) ? (pages as ReadonlyArray<string>) : null;
}

/** The design's theme as grounds read it, once a text. */
let grounds: { readonly theme: string; readonly read: ReturnType<typeof pageTheme> } | null = null;

/**
 * Whether this person sees a loose thing on its page's paper (`keepsPaper`): its words shown in
 * another scheme than the canvas's ground they see it on. Never a page's, never a shape's.
 */
export function paperShown(session: DesignSession, screen: string): boolean {
  const theme = session.files.get(THEME_FILE)?.text ?? null;
  const tree = session.tree(screen);
  const thing = tree ? looseThingOf(tree, theme) : null;
  const text = session.files.get(screen)?.text;
  if (!tree || thing === null || text === undefined || !holdsWords(tree, thing)) return false;
  // The design's colours over its library's, as its pages paint them.
  const both = `${session.library?.files.get(THEME_FILE)?.text ?? ""}\n${theme ?? ""}`;
  if (grounds?.theme !== both) grounds = { theme: both, read: pageTheme(both) };
  const page = pageScheme({ tree, text }, grounds.read, session.screenTheme);
  return keepsPaper(true, page, session.groundScheme);
}
