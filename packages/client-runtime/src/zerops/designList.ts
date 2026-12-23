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
    const { home, guide, pages } = read.value;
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
    };
  }
  if (read.state === "failed") return { state: "failed", message: failureMessage(read.failure) };
  return READING;
}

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
