/**
 * The screens of the Mate's designs a turn drew or looked at, by design: what its reply shows of
 * them, in place of the browser's pictures of the same screens.
 */
import { designLookOf, screenWords } from "@t3tools/client-runtime/zerops/designLooks";
import { designFileKind } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { screenNameIn } from "../screenName";

/** A screen's name as every surface says it: the design's one rule (`screenName.ts`). */
export function screenTitleOf(files: ReadonlyMap<string, DesignText>, screen: string): string {
  return screenNameIn(files, screen);
}

/** A file of a design the server saw a run's agent change: the design's folder name and the file. */
export interface DrawnFile {
  readonly design: string;
  readonly file: string;
}

/** A design's folder's own name: `app/design/checkout` is `checkout`. */
const folderName = (path: string): string => path.replace(/\/+$/u, "").split("/").at(-1) ?? path;

/** A design's screens a turn touched, in the order it first touched them. */
export interface TurnDesign {
  readonly path: string;
  readonly name: string;
  readonly screens: ReadonlyArray<string>;
  /** Those of them a call is writing this moment. */
  readonly writing: ReadonlyArray<string>;
}

/** The screen of `design` a written path names, or null: a path as a call wrote it, either root. */
function screenIn(written: string, design: string): string | null {
  const folder = `${design.replace(/\/+$/u, "")}/`;
  const at = written.startsWith(folder) ? 0 : written.indexOf(`/${folder}`);
  if (at < 0) return null;
  const file = written.slice(at === 0 ? folder.length : at + folder.length + 1);
  return designFileKind(file) === "screen" ? file : null;
}

/**
 * The designs a turn drew in or looked at, each with its screens: written first, then looked at,
 * each once. A design the Mate's list does not hold names nothing.
 */
export function turnDesigns(input: {
  readonly designs: ReadonlyArray<{ readonly path: string; readonly name: string }>;
  readonly wrote: ReadonlyArray<string>;
  /** The addresses its browser checks looked at. */
  readonly looked: ReadonlyArray<string>;
  /** The paths a call is writing this moment, among `wrote`. */
  readonly writing?: ReadonlyArray<string>;
  /** What the server saw its agent draw however it wrote it (`OutcomeModel.drew`), after `wrote`. */
  readonly drew?: ReadonlyArray<DrawnFile>;
}): ReadonlyArray<TurnDesign> {
  const found = new Map<string, string[]>();
  const add = (path: string, screen: string) => {
    const screens = found.get(path) ?? [];
    if (!screens.includes(screen)) screens.push(screen);
    found.set(path, screens);
  };
  for (const written of input.wrote) {
    for (const design of input.designs) {
      const screen = screenIn(written, design.path);
      if (screen !== null) add(design.path, screen);
    }
  }
  for (const drawn of input.drew ?? []) {
    if (designFileKind(drawn.file) !== "screen") continue;
    for (const design of input.designs)
      if (folderName(design.path) === drawn.design) add(design.path, drawn.file);
  }
  for (const address of input.looked) {
    const look = designLookOf(address);
    if (look?.screen == null) continue;
    if (input.designs.some((design) => design.path === look.design)) add(look.design, look.screen);
  }
  return input.designs.flatMap((design) => {
    const screens = found.get(design.path);
    if (screens === undefined) return [];
    const writing = (input.writing ?? []).flatMap((path) => screenIn(path, design.path) ?? []);
    return [{ path: design.path, name: design.name, screens, writing }];
  });
}

/** A step of a turn's work as the working card holds it: its state, and the files its calls write. */
interface WritingStep {
  readonly state: string;
  readonly entries: ReadonlyArray<{ readonly changedFiles?: ReadonlyArray<string> }>;
}

/**
 * What a turn at work has written so far, each path once in the order it was first written, and
 * the paths its running calls write this moment: the working card's one row of screens.
 */
export function writtenSoFar(steps: ReadonlyArray<WritingStep>): {
  readonly wrote: ReadonlyArray<string>;
  readonly writing: ReadonlyArray<string>;
} {
  const wrote: string[] = [];
  const writing: string[] = [];
  for (const step of steps) {
    for (const entry of step.entries) {
      for (const path of entry.changedFiles ?? []) {
        if (!wrote.includes(path)) wrote.push(path);
        if (step.state === "running" && !writing.includes(path)) writing.push(path);
      }
    }
  }
  return { wrote, writing };
}

/** Whether a page a check took is one of the Mate's own designs: its picture is the design row's. */
export const isDesignPage = (page: string): boolean =>
  /\/api\/mate\/design\/(?:screen|sheet)(?:[?#]|$)/u.test(page);

/** A path a call wrote that is a screen of some design: `…/design/<name>/<screen>.html`. */
const DESIGN_SCREEN_PATH = /(?:^|\/)design\/[^/]+\/[^/]+\.html?$/u;

/**
 * Whether a turn touched a design at all, before the Mate's designs are read: its reply keeps room
 * for their row from its first paint.
 */
export const touchesDesigns = (
  wrote: ReadonlyArray<string>,
  looked: ReadonlyArray<string>,
  drew: ReadonlyArray<DrawnFile> = [],
): boolean =>
  wrote.some((path) => DESIGN_SCREEN_PATH.test(path)) ||
  drew.some((drawn) => designFileKind(drawn.file) === "screen") ||
  looked.some((address) => designLookOf(address) !== null);

/** A file of one of the Mate's designs, as a person names it. */
export interface DesignFileNamed {
  readonly design: string;
  readonly designName: string;
  /** The file in the design (`home.html`, `parts/button.html`); null for the design's folder. */
  readonly file: string | null;
  /** "Home", "button", or the design's own name for its folder. */
  readonly name: string;
}

/**
 * The design file a path names, as a call wrote it or a list holds it (either root): a screen by
 * its name, a component by its own, the folder by the design's. Null for any other file.
 */
export function designFileNamed(
  designs: ReadonlyArray<{ readonly path: string; readonly name: string }>,
  path: string,
): DesignFileNamed | null {
  const written = path.replace(/\/+$/u, "");
  for (const design of designs) {
    const folder = design.path.replace(/\/+$/u, "");
    if (written === folder || written.endsWith(`/${folder}`)) {
      return { design: design.path, designName: design.name, file: null, name: design.name };
    }
    const at = written.startsWith(`${folder}/`) ? 0 : written.indexOf(`/${folder}/`);
    if (at < 0) continue;
    const file = written.slice(at === 0 ? folder.length + 1 : at + folder.length + 2);
    const kind = designFileKind(file);
    if (kind === "screen") {
      return { design: design.path, designName: design.name, file, name: screenWords(file) };
    }
    if (kind === "part") {
      const part = file.replace(/^parts\//u, "").replace(/\.html?$/u, "");
      return { design: design.path, designName: design.name, file, name: part };
    }
  }
  return null;
}

/** A page's device after its name: "Birthday Poster · Phone", "Pay, phone". */
const DEVICE_AFTER = /(?:\s*[·,|–—-]\s*|\s+)(phone|mobile|tablet|desktop)$/u;

/**
 * Whether the words before a file's name in a sentence end on it already ("Home · Parcel First"
 * before `home.v2.html`), whatever case, the punctuation that leads into the file, and the device
 * the words say after a name that has none.
 */
export function endsOnName(words: string, name: string): boolean {
  const plain = (text: string) => text.trim().toLowerCase().replace(DEVICE_AFTER, " $1");
  const said = plain(words.replace(/[\s:(,—–-]+$/u, ""));
  const called = plain(name);
  if (called.length === 0) return false;
  return said.endsWith(called) || said.replace(DEVICE_AFTER, "").endsWith(called);
}

/**
 * The designs, by folder name, a turn drew in: those its calls' paths write into
 * (`…/design/<name>/<screen>.html`) and those the server saw its agent change (`drew`).
 */
export function designsDrawnIn(
  wrote: ReadonlyArray<string>,
  drew: ReadonlyArray<DrawnFile> = [],
): ReadonlyArray<string> {
  const names = new Set<string>();
  for (const path of wrote) {
    const name = /(?:^|\/)design\/([^/]+)\/[^/]+\.html?$/u.exec(path)?.[1];
    if (name !== undefined) names.add(name);
  }
  for (const drawn of drew) if (designFileKind(drawn.file) === "screen") names.add(drawn.design);
  return [...names];
}

/** A design's folder name as `designsDrawnIn` names it: `app/design/checkout` is `checkout`. */
export const designFolderOf = (path: string): string => folderName(path);
