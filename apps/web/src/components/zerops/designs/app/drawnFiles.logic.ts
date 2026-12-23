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

const showsOf = (file: string): boolean => {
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
  drew.some((drawn) => showsOf(drawn.file)) ||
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
