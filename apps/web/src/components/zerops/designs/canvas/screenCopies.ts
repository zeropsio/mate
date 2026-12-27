/**
 * Screens made by hand: a frame drawn on the empty ground becomes a new screen of its size where
 * it was drawn, and a copy of a screen (⌘D, ⌘V, or a drag with ⌥) is a new file under its screen's name and the
 * next free number. Each is one change with its place in `design.json`: one undo takes back both.
 */
import type { CarriedLook } from "@t3tools/shared/design/carry";
import { applyEdit } from "@t3tools/shared/design/edit";
import { readManifest, THEME_FILE, writeManifest } from "@t3tools/shared/design/format";
import type { Box, DesignText, Point } from "@t3tools/shared/design/model";
import { copyName } from "@t3tools/shared/design/naming";
import { readScreen } from "@t3tools/shared/design/tree";

import type { DesignSession, DesignSessionStore, FileChange } from "../designSession";
import { landedLook, lookChanges } from "./carriedLook";
import { screenFile } from "../screenFiles";
import { keepMeasured, measuredFor } from "../pageHeights";
import { madeMeanwhileLine } from "../people/clashLines";
import { stillsOf } from "../stage/stills";

/** The room a copy made beside its screen leaves between them, as screens stand in a row. */
const COPY_GAP = 120;

/**
 * The new screens' places in `design.json`, every screen standing where it stands (`standStill`):
 * a page put down by hand moves nothing else. `made`: the new screens' texts.
 */
const placesChange = (
  session: DesignSession,
  places: ReadonlyMap<string, Point>,
  made: ReadonlyMap<string, string>,
): FileChange => ({
  file: "design.json",
  apply: (text) => {
    const manifest = readManifest(text);
    return writeManifest(
      text,
      session.standStill(
        manifest,
        { ...manifest, places: { ...manifest.places, ...Object.fromEntries(places) } },
        made,
      ),
    );
  },
  refused: "The design's places could not be saved.",
});

const created = (
  files: ReadonlyMap<string, DesignText>,
  file: string,
  text: string,
): FileChange => ({
  file,
  apply: (current) => (current === null ? text : undefined),
  refused: madeMeanwhileLine(files, file, text),
});

/**
 * A new screen of the box's size where it stands: empty where a frame was drawn on the ground, or
 * holding `body` under `title` (a picture of a page, beside it).
 */
/**
 * The look the design's own pages stand on (their paper, ink and font, as their bodies say it): the
 * body class most of its screens share, so a new page wears it too. None: the design says none.
 */
function designBodyClass(session: DesignSession): string | null {
  const counts = new Map<string, number>();
  for (const screen of session.screens) {
    const tree = session.tree(screen);
    const look = tree?.nodes.get(tree.body)?.attributes.get("class")?.trim();
    if (look) counts.set(look, (counts.get(look) ?? 0) + 1);
  }
  let best: string | null = null;
  for (const [look, count] of counts) if (best === null || count > counts.get(best)!) best = look;
  return best;
}

export function newScreenAt(store: DesignSessionStore, box: Box, made?: NewScreen): string | null {
  const session = store.getState();
  if (!session.mayEdit) return null;
  const { file, changes } = newScreenChanges(session, box, made);
  session.changeDesign({ files: changes });
  session.select({ kind: "screens", screens: [file] });
  return file;
}

export interface NewScreen {
  readonly title: string;
  readonly body: string;
  /** The look its one element starts in (a text's face), written on it in the same change. */
  readonly look?: Readonly<Record<string, string | null>> | null;
  /** The paper, ink and font it stands on; by default the design's own pages'. */
  readonly bodyClass?: string | null;
  /** Classes its one element takes besides its own (what it inherited where it stood). */
  readonly classes?: ReadonlyArray<string>;
}

/**
 * A new screen's file and its place in `design.json`, as changes to make in one step with others
 * (a thing taken out of a page onto the ground leaves it in the same step).
 */
export function newScreenChanges(
  session: DesignSession,
  box: Box,
  made?: NewScreen,
): { readonly file: string; readonly changes: ReadonlyArray<FileChange> } {
  const count = session.screens.length + 1;
  const title = made?.title ?? `Screen ${String(count)}`;
  const file = session.newScreenFile(title);
  const bodyClass = made?.bodyClass === undefined ? designBodyClass(session) : made.bodyClass;
  const plain = screenFile({
    title,
    width: Math.max(1, Math.round(box.width)),
    height: Math.max(1, Math.round(box.height)),
    body: made?.body ?? "",
    ...(bodyClass === null ? {} : { bodyClass }),
  });
  const tree = made?.look || made?.classes?.length ? readScreen(plain) : null;
  const element = tree?.nodes.get(tree.nodes.get(tree.body)?.children[0] ?? "");
  const theme = session.files.get(THEME_FILE)?.text ?? null;
  const withClasses =
    element && made?.classes?.length
      ? (applyEdit(
          plain,
          {
            kind: "attribute",
            nodes: [element.id],
            name: "class",
            value: [element.attributes.get("class") ?? "", ...made.classes].join(" ").trim(),
          },
          theme,
        )?.text ?? plain)
      : plain;
  const text =
    made?.look && element
      ? (applyEdit(withClasses, { kind: "style", nodes: [element.id], set: made.look }, theme)
          ?.text ?? withClasses)
      : withClasses;
  const place = { x: Math.round(box.x), y: Math.round(box.y) };
  return {
    file,
    changes: [
      created(session.files, file, text),
      placesChange(session, new Map([[file, place]]), new Map([[file, text]])),
    ],
  };
}

/**
 * An empty desktop screen at the end of the design's last row, in sight and in hand: the menu's
 * own way to a page drawn by hand, beside the frame drawn on the ground.
 */
export function addScreen(store: DesignSessionStore): void {
  const session = store.getState();
  const boxes = session.screens.flatMap((screen) => {
    const place = session.places.get(screen);
    return place ? [{ ...place, height: session.heights.get(screen) ?? place.height }] : [];
  });
  const y = Math.max(0, ...boxes.map((box) => box.y));
  const row = boxes.filter((box) => box.y + box.height > y);
  const end = row.length === 0 ? 0 : Math.max(...row.map((box) => box.x + box.width)) + COPY_GAP;
  const box = { x: end, y, width: 1440, height: 900 };
  if (newScreenAt(store, box) !== null) store.getState().see([box]);
}

/** A screen's file under the name its copy gets (`Home 2`). */
const copyText = (text: string, named: string) => {
  const escaped = named.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
  return /<title>[^<]*<\/title>/u.test(text)
    ? text.replace(/<title>[^<]*<\/title>/u, `<title>${escaped}</title>`)
    : text.replace(/<body/u, `<title>${escaped}</title>\n<body`);
};

/**
 * Copies of the screens, each at the place `at` gives for it (by default at the free end of its
 * screen's row), all as one change; the copies are selected.
 */
export function copyScreens(
  store: DesignSessionStore,
  screens: ReadonlyArray<string>,
  at?: (screen: string, place: Box) => Point,
  /** The text to copy where it is not the screen's as it stands now: what was copied earlier. */
  texts?: ReadonlyMap<string, string>,
): ReadonlyArray<string> {
  const session = store.getState();
  if (!session.mayEdit) return [];
  const taken = new Set(session.files.keys());
  // Every screen's own title: a copy's name is the next free one among them.
  const titles = new Set(
    session.screens.map((each) => session.tree(each)?.head.title ?? each.replace(/\.html?$/u, "")),
  );
  const files: FileChange[] = [];
  const places = new Map<string, Point>();
  const copies: string[] = [];
  const sources: string[] = [];
  const copiedTexts: string[] = [];
  const boxes: Box[] = [];
  /** Past the last screen (or copy) standing level with this height: free room in its row. */
  const rowEnd = (y: number, height: number) => {
    let end = -Infinity;
    for (const [file, place] of session.places) {
      const bottom = place.y + (session.heights.get(file) ?? place.height);
      if (place.y < y + height && y < bottom) end = Math.max(end, place.x + place.width);
    }
    // The copies made before it stand there too, each as tall as what it copies.
    for (const box of boxes)
      if (box.y < y + height && y < box.y + box.height) end = Math.max(end, box.x + box.width);
    return end + COPY_GAP;
  };
  // Several copied stand as they stood, the whole arrangement moved past its rows' end as one
  // (2.10): never each to its own row, where they swap their order or lie on each other.
  const chosen = screens.flatMap((screen) => {
    const place = session.places.get(screen);
    return place ? [{ ...place, height: session.heights.get(screen) ?? place.height }] : [];
  });
  const left = Math.min(...chosen.map((box) => box.x));
  const top = Math.min(...chosen.map((box) => box.y));
  const bottom = Math.max(...chosen.map((box) => box.y + box.height));
  const by = chosen.length > 1 ? rowEnd(top, bottom - top) - left : null;
  const ordered = screens.toSorted((a, b) => {
    const pa = session.places.get(a);
    const pb = session.places.get(b);
    return pa && pb ? pa.y - pb.y || pa.x - pb.x : 0;
  });
  for (const screen of ordered) {
    const text = texts?.get(screen) ?? session.files.get(screen)?.text;
    const place = session.places.get(screen);
    if (text === undefined || !place) continue;
    const title = session.tree(screen)?.head.title ?? screen.replace(/\.html?$/u, "");
    const named = copyName(title, titles);
    titles.add(named);
    const file = session.newScreenFile(named, taken);
    taken.add(file);
    const height = session.heights.get(screen) ?? place.height;
    const where =
      at?.(screen, { ...place, height }) ??
      (by === null ? { x: rowEnd(place.y, height), y: place.y } : { x: place.x + by, y: place.y });
    const copied = copyText(text, named);
    copiedTexts.push(copied);
    // As tall as what it copies from the first frame, its rows standing where they will stay.
    const theme = session.files.get("theme.css")?.text ?? null;
    const holds = measuredFor(session.path, screen, text, theme);
    if (holds !== undefined) keepMeasured(session.path, file, copied, theme, holds);
    files.push(created(session.files, file, copied));
    places.set(file, { x: Math.round(where.x), y: Math.round(where.y) });
    copies.push(file);
    sources.push(screen);
    boxes.push({ x: where.x, y: where.y, width: place.width, height });
  }
  if (copies.length === 0) return [];
  const made = new Map(copies.map((copy, at) => [copy, copiedTexts[at]!]));
  session.changeDesign({ files: [...files, placesChange(session, places, made)] });
  const stills = stillsOf(store);
  copies.forEach((copy, at) => stills.standIn(copy, sources[at]!));
  session.select({ kind: "screens", screens: copies });
  // Put at its row's end by us, it may stand past the edge or under a card: it comes into sight.
  if (at === undefined) store.getState().see(boxes);
  return copies;
}

/** How the canvas's clipboard names the screens it copied: their files and texts, as JSON. */
export const SCREENS_TYPE = "application/x-design-screens";

export interface CopiedScreen {
  readonly file: string;
  readonly text: string;
}

/** What `SCREENS_TYPE` carried, or null when it is not that. */
export function readCopiedScreens(words: string | undefined): ReadonlyArray<CopiedScreen> | null {
  if (words === undefined) return null;
  try {
    const read: unknown = JSON.parse(words);
    if (!Array.isArray(read)) return null;
    const screens = read.filter(
      (each): each is CopiedScreen =>
        typeof each === "object" &&
        each !== null &&
        typeof (each as CopiedScreen).file === "string" &&
        typeof (each as CopiedScreen).text === "string",
    );
    return screens.length > 0 ? screens : null;
  } catch {
    return null;
  }
}

/**
 * Screens copied on a canvas, pasted: each a new screen, never poured into the screen that is
 * selected. One copied in this design is a copy of it, as ⌘D makes one (`Home 2`, at the free
 * end of its row); one from another design comes as it was copied, after the screens here.
 */
export function pasteScreens(
  store: DesignSessionStore,
  copied: ReadonlyArray<CopiedScreen>,
  look: CarriedLook | null = null,
): boolean {
  const session = store.getState();
  if (!session.mayEdit) return false;
  const here = copied.filter((each) => session.places.has(each.file));
  const made = [
    ...copyScreens(
      store,
      here.map((each) => each.file),
      undefined,
      new Map(here.map((each) => [each.file, each.text])),
    ),
  ];
  // From another design: as it was copied, with what it needs to look so here (`carriedLook.ts`),
  // all of it one step.
  const taken = new Set(store.getState().files.keys());
  const now = store.getState();
  const landed = look === null ? null : landedLook(now, look, null);
  const changes: FileChange[] = [];
  for (const each of copied) {
    if (here.includes(each)) continue;
    const title = /<title>([^<]*)<\/title>/u.exec(each.text)?.[1]?.trim();
    const file = now.newScreenFile(title || each.file.replace(/\.html?$/u, ""), taken);
    taken.add(file);
    changes.push(created(now.files, file, landed === null ? each.text : landed.markup(each.text)));
    made.push(file);
  }
  if (changes.length > 0)
    now.changeDesign({
      files: [
        ...(landed === null ? [] : lookChanges(landed, now.files.get(THEME_FILE)?.text ?? null)),
        ...changes,
      ],
    });
  if (made.length > 0) store.getState().select({ kind: "screens", screens: made });
  return made.length > 0;
}
