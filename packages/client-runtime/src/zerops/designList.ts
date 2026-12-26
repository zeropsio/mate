/**
 * The project's designs as the side panel's Design tab shows them: still being read, the list with
 * the folder a new design goes in, or why it could not be read.
 */
import type { DesignBy, DesignList, DesignSummary } from "@t3tools/contracts";

import type { FailureReason, Known } from "./knowledge/index.ts";

export type DesignListView =
  | { readonly state: "reading" }
  | {
      readonly state: "known";
      /** The project's, the same for every Mate of it. */
      readonly designs: ReadonlyArray<DesignSummary>;
      /** Found in a service's code or a Mate's own folder: nobody else sees them until they move. */
      readonly elsewhere: ReadonlyArray<DesignSummary>;
      /** The folder a new design goes in, as its path begins; null: the Mate's server keeps none. */
      readonly home: string | null;
      /** The guide's whole address, for the agent in the container (`<design_context>`). */
      readonly guide: string;
      /** The Mate's own browser can bring a page of the web in. */
      readonly pages: boolean;
      /** Every design the project holds is listed: false while the Mate still brings them in. */
      readonly whole: boolean;
    }
  | { readonly state: "failed"; readonly message: string };

const READING: DesignListView = { state: "reading" };

const failureMessage = (failure: FailureReason): string =>
  failure.kind === "refused"
    ? failure.words
    : failure.kind === "offline"
      ? "You're offline."
      : "The Mate didn't answer.";

/** `named`: who drew, by the names the app goes by; a save keeps the ones of its time. */
export function designListView(
  read: Known<DesignList>,
  named: (by: ReadonlyArray<DesignBy>) => ReadonlyArray<DesignBy> = (by) => by,
): DesignListView {
  if (read.state === "known") {
    const { home, guide, pages, whole } = read.value;
    const designs = read.value.designs.map((design) =>
      design.saved?._tag === "saved"
        ? { ...design, saved: { ...design.saved, by: named(design.saved.by) } }
        : design,
    );
    return {
      state: "known",
      designs: designs.filter((design) => design.movable !== true),
      elsewhere: designs.filter((design) => design.movable === true),
      home: home ?? null,
      guide,
      pages: pages === true,
      whole: whole !== false,
    };
  }
  if (read.state === "failed") return { state: "failed", message: failureMessage(read.failure) };
  return READING;
}

/** Whether the Mate still brings the project's designs in and has not brought this one in yet. */
export const designStillComing = (read: Known<DesignList>, path: string | null): boolean =>
  read.state === "known" &&
  read.value.whole === false &&
  !read.value.designs.some((design) => design.path === path);

/** The project's designs as HQ holds them, read beside the Mate's own (`hqGitBrowse/designs`). */
export type SavedDesignList =
  | { readonly state: "reading" }
  | { readonly state: "known"; readonly designs: ReadonlyArray<DesignSummary> }
  | { readonly state: "failed"; readonly words: string };

/**
 * The list as the panel shows it. `saved` while the Mate has not listed its designs: the project's
 * are being read through HQ, are the list (`read`), or could not be (`none`).
 */
export type StandingDesignList = DesignListView & {
  readonly saved?: "reading" | "read" | "none";
};

/**
 * The designs the panel lists: the Mate's own once it holds every design of the project; until then
 * the project's as HQ holds them (`hq`, null where not read) stand with it, whole from the start,
 * each design once by its path and the Mate's own where both hold it. While HQ is read beside a Mate
 * still bringing designs in, the list is still being read: it never grows one by one. `named`: who
 * drew, by the names the app goes by.
 */
export function standingDesignList(
  own: DesignListView,
  hq: SavedDesignList | null,
  named: (by: ReadonlyArray<DesignBy>) => ReadonlyArray<DesignBy>,
): StandingDesignList {
  if (hq === null || (own.state === "known" && own.whole)) return own;
  if (own.state === "known") {
    if (hq.state === "reading") return { state: "reading" };
    if (hq.state === "failed") return own;
    const here = new Set(own.designs.map((design) => design.path));
    return {
      ...own,
      designs: [
        ...own.designs,
        ...hq.designs.flatMap((design) =>
          here.has(design.path) ? [] : [withNames(design, named)],
        ),
      ],
    };
  }
  if (hq.state !== "known") return { ...own, saved: hq.state === "reading" ? "reading" : "none" };
  return {
    state: "known",
    designs: hq.designs.map((design) => withNames(design, named)),
    elsewhere: [],
    home: null,
    guide: "",
    pages: false,
    whole: false,
    saved: "read",
  };
}

const withNames = (
  design: DesignSummary,
  named: (by: ReadonlyArray<DesignBy>) => ReadonlyArray<DesignBy>,
): DesignSummary =>
  design.saved?._tag === "saved"
    ? { ...design, saved: { ...design.saved, by: named(design.saved.by) } }
    : design;

/** A design being moved into the project: from its place, and, once done, where it went. */
export interface DesignMove {
  readonly from: string;
  readonly to: string | null;
}

const folderNameOf = (path: string): string => path.replace(/\/+$/u, "").split("/").at(-1) ?? path;

/**
 * The list while a design moves into the project, one card for it throughout: until the move is
 * done its old place stands alone (the copy taking shape at the new place is not yet a design);
 * once done, its new place alone, the old one gone even while a read from before still lists it.
 */
export function designListMoving(view: DesignListView, move: DesignMove | null): DesignListView {
  if (view.state !== "known" || move === null) return view;
  const name = folderNameOf(move.from);
  if (move.to === null) {
    return {
      ...view,
      designs: view.designs.filter(
        (design) => design.path === move.from || folderNameOf(design.path) !== name,
      ),
    };
  }
  return { ...view, elsewhere: view.elsewhere.filter((design) => design.path !== move.from) };
}
