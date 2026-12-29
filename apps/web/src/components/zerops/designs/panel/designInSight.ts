/**
 * The design a conversation shows its person, as each message from it tells the Mate: one line in
 * front of the words for the agent alone (`agentNotes`), never in the words, so the person's record
 * stays what they sent and no chip says it. What they selected still goes as its own block
 * (`designPointing.ts`). A design in a tab that is not in sight is not said.
 */
import { ENGINE_SEND_CONTEXT_LIMITS, type ScopedThreadRef } from "@t3tools/contracts";
import { designFileKind, folderInWords } from "@t3tools/shared/design/format";
import { elementOrder } from "@t3tools/shared/design/tree";
import { listWords } from "@t3tools/shared/listWords";

import type { RightPanelSurface } from "~/rightPanelStore";
import { designGuideNow } from "~/zerops/designs/useDesign";

import { heldPageInView, heldSession } from "../canvas/heldSessions";
import { designFolderName } from "./designPointing";

/** A design's tab in the panel: its folder, and its name as the tab says it. */
export interface DesignTab {
  readonly path: string;
  readonly name: string;
}

/**
 * The design in sight in the conversation's panel: its tab active in an open panel (`active`, null
 * while the panel is closed), not stepped aside for the conversation (`aside`). The way in, the
 * list of designs, is no design.
 */
export function designSeen(active: RightPanelSurface | null, aside: boolean): DesignTab | null {
  if (aside || active?.kind !== "design" || !("path" in active)) return null;
  return { path: active.path, name: active.name ?? folderInWords(designFolderName(active.path)) };
}

/** A page of the design as its canvas holds it: `blank` where nothing is drawn in it yet. */
export interface HeldPage {
  readonly title: string;
  readonly file: string;
  readonly blank: boolean;
}

/** What a context line holds at most (the engine's bound): each line here is made to fit, never cut. */
const MOST = ENGINE_SEND_CONTEXT_LIMITS.lineChars;

/**
 * The lines a message carries for its Mate while the design stands in sight, each whole within the
 * bound: the design with its folder (and the page in view where that fits); its blank pages, which
 * its agent writes into rather than making anew (a write tool refuses a file it never read), as
 * many as fit and how many more; and the guide's address, on a line of its own.
 */
export function designInSightLines(
  design: DesignTab & {
    /** The one page in view, where only one is; null where none or several are. */
    readonly page: { readonly title: string; readonly file: string } | null;
    /** Its pages as its canvas holds them; only the blank ones are said. */
    readonly pages: ReadonlyArray<HeldPage>;
    /** The guide's address, as the design list gives it; null while unread. */
    readonly guide: string | null;
  },
): ReadonlyArray<string> {
  const open = `The person has the design "${design.name}" open in the Design tab: ${design.path}`;
  const inView = [
    design.page === null ? null : `, its page "${design.page.title}" (${design.page.file}) in view`,
    design.page === null ? null : `, its page ${design.page.file} in view`,
    "",
  ].find((one) => one !== null && open.length + one.length + 1 <= MOST)!;
  const blank = design.pages
    .filter((page) => page.blank)
    .map(({ title, file }) => `"${title}" (${file})`);
  const head = `Blank in it, to read and then write into, never to make anew: `;
  // As many as fit whole, then how many more.
  let said = blank.length;
  const listed = (count: number) =>
    `${head}${listWords(count === blank.length ? blank : [...blank.slice(0, count), `${String(blank.length - count)} more`])}.`;
  while (said > 0 && listed(said).length > MOST) said -= 1;
  return [
    // A name too long to stand with the folder gives way to the folder, which the Mate reads.
    `${open}${inView}.`.length <= MOST
      ? `${open}${inView}.`
      : `The person has a design open in the Design tab: ${design.path}.`,
    ...(blank.length === 0 ? [] : [listed(said)]),
    ...(design.guide === null ? [] : [`How to write a design, read once: ${design.guide}`]),
  ];
}

/** The one page in view on the design's canvas as its tab holds it, read now; null for none or several. */
export function pageInSight(
  ref: ScopedThreadRef,
  design: DesignTab,
): { readonly title: string; readonly file: string } | null {
  const file = heldPageInView(ref, design.path);
  const session = file === null ? undefined : heldSession(ref, design.path)?.getState();
  return file === null || session === undefined ? null : { title: session.screenName(file), file };
}

/** The design's pages as its tab holds them, read now; none where its canvas is not held. */
export function pagesInSight(ref: ScopedThreadRef, design: DesignTab): ReadonlyArray<HeldPage> {
  const session = heldSession(ref, design.path)?.getState();
  if (session === undefined) return [];
  return [...session.files.keys()]
    .filter((file) => designFileKind(file) === "screen")
    .toSorted()
    .map((file) => {
      const tree = session.tree(file);
      return {
        title: session.screenName(file),
        file,
        blank: tree !== null && elementOrder(tree).length === 0,
      };
    });
}

/** The lines for the design in sight, with its pages as its canvas holds them, read at the send. */
export function designInSightNow(ref: ScopedThreadRef, design: DesignTab): ReadonlyArray<string> {
  return designInSightLines({
    ...design,
    page: pageInSight(ref, design),
    pages: pagesInSight(ref, design),
    guide: designGuideNow(ref.environmentId),
  });
}
