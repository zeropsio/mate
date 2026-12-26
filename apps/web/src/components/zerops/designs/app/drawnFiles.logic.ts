/** Which designs and pages a turn drew, by the paths it wrote alone: no page of a design is read. */
import { designLookOf } from "@t3tools/client-runtime/zerops/designLooks";
import { designFileKind } from "@t3tools/shared/design/format";

/** A file of a design the server saw a run's agent change: the design's folder name and the file. */
export interface DrawnFile {
  readonly design: string;
  readonly file: string;
  /** What the run did to it, where the server says: absent from a Mate before it did. */
  readonly how?: "added" | "changed" | "removed";
}

/** A path a call wrote that a reply shows of some design: a screen, a component or its theme. */
const DESIGN_SHOWN_PATH = /(?:^|\/)design\/[^/]+\/(?:(?:parts\/)?[^/]+\.html?|theme\.css)$/u;

/**
 * Whether a file of a design is something drawn: a page, a component or the theme. A picture or a
 * font it brings is not; every line and picture of what a turn drew asks here.
 */
export const isDrawnFile = (file: string): boolean => {
  const kind = designFileKind(file);
  return kind === "screen" || kind === "part" || kind === "theme";
};

/**
 * Whether a turn touched a design at all, before the Mate's designs are read: its reply keeps room
 * for their row from its first paint.
 */
export const touchesDesigns = (
  wrote: ReadonlyArray<string>,
  looked: ReadonlyArray<string>,
  drew: ReadonlyArray<DrawnFile> = [],
): boolean =>
  wrote.some((path) => DESIGN_SHOWN_PATH.test(path)) ||
  drew.some((drawn) => isDrawnFile(drawn.file)) ||
  looked.some((address) => designLookOf(address) !== null);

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

/**
 * How many pages of the Mate's designs a turn drew, each once: what its line says in place of the
 * files it edited. A page the run took away is none.
 */
export function pagesDrawn(
  wrote: ReadonlyArray<string>,
  drew: ReadonlyArray<DrawnFile> = [],
): number {
  const pages = new Set<string>();
  for (const path of wrote) {
    const found = /(?:^|\/)design\/([^/]+)\/([^/]+\.html?)$/u.exec(path);
    if (found !== null) pages.add(`${found[1]!}/${found[2]!}`);
  }
  for (const drawn of drew) {
    if (designFileKind(drawn.file) !== "screen") continue;
    if (drawn.how === "removed") pages.delete(`${drawn.design}/${drawn.file}`);
    else pages.add(`${drawn.design}/${drawn.file}`);
  }
  return pages.size;
}

/** A design a turn touched as its outcome alone says it: its folder's name and the pages it drew. */
export interface DesignAhead {
  readonly folder: string;
  readonly pages: ReadonlyArray<string>;
}

/**
 * The designs a turn's reply shows and the pages of each, by the paths it wrote and what the
 * server saw it draw alone, before the Mate's designs are read: what its row holds room for from
 * its first paint (`turnDesigns` says them once they are read). Where it drew in none, those it
 * looked at; a page it took away is none.
 */
export function designsAhead(
  wrote: ReadonlyArray<string>,
  looked: ReadonlyArray<string>,
  drew: ReadonlyArray<DrawnFile> = [],
): ReadonlyArray<DesignAhead> {
  const found = new Map<string, string[]>();
  const add = (folder: string, file: string, removed = false) => {
    const pages = found.get(folder) ?? [];
    const at = pages.indexOf(file);
    if (removed && at >= 0) pages.splice(at, 1);
    else if (!removed && at < 0 && designFileKind(file) === "screen") pages.push(file);
    found.set(folder, pages);
  };
  for (const path of wrote) {
    const written = /(?:^|\/)design\/([^/]+)\/((?:parts\/)?[^/]+\.html?|theme\.css)$/u.exec(path);
    if (written !== null) add(written[1]!, written[2]!);
  }
  for (const drawn of drew) {
    if (isDrawnFile(drawn.file)) add(drawn.design, drawn.file, drawn.how === "removed");
  }
  if (found.size === 0)
    for (const address of looked) {
      const look = designLookOf(address);
      if (look?.screen == null) continue;
      add(look.design.replace(/\/+$/u, "").split("/").at(-1) ?? look.design, look.screen);
    }
  return [...found].map(([folder, pages]) => ({ folder, pages }));
}
