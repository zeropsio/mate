/**
 * The screens of the Mate's designs a turn drew or looked at, by design: what its reply shows of
 * them, in place of the browser's pictures of the same screens.
 */
import { designLookOf, screenWords } from "@t3tools/client-runtime/zerops/designLooks";
import { designFileKind } from "@t3tools/shared/design/format";

/** A design's screens a turn touched, in the order it first touched them. */
export interface TurnDesign {
  readonly path: string;
  readonly name: string;
  readonly screens: ReadonlyArray<string>;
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
  for (const address of input.looked) {
    const look = designLookOf(address);
    if (look?.screen == null) continue;
    if (input.designs.some((design) => design.path === look.design)) add(look.design, look.screen);
  }
  return input.designs.flatMap((design) => {
    const screens = found.get(design.path);
    return screens === undefined ? [] : [{ path: design.path, name: design.name, screens }];
  });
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
): boolean =>
  wrote.some((path) => DESIGN_SCREEN_PATH.test(path)) ||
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
