/**
 * The design a conversation shows its person, as each message from it tells the Mate: one line in
 * front of the words for the agent alone (`agentNotes`), never in the words, so the person's record
 * stays what they sent and no chip says it. What they selected still goes as its own block
 * (`designPointing.ts`). A design in a tab that is not in sight is not said.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { folderInWords } from "@t3tools/shared/design/format";
import { createContext } from "react";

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

/** The line a message carries for its Mate while the design stands in sight. */
export function designInSightNote(
  design: DesignTab & {
    /** The one page in view, where only one is; null where none or several are. */
    readonly page: { readonly title: string; readonly file: string } | null;
    /** The guide's address, as the design list gives it; null while unread. */
    readonly guide: string | null;
  },
): string {
  const page =
    design.page === null ? "" : `, its page "${design.page.title}" (${design.page.file}) in view`;
  const guide = design.guide === null ? "" : ` How to write a design, read once: ${design.guide}`;
  return `The person has the design "${design.name}" open in the Design tab: ${design.path}${page}.${guide}`;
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

/** The line for the design in sight, with the page in view on its canvas, read at the send. */
export function designInSightNow(ref: ScopedThreadRef, design: DesignTab): string {
  return designInSightNote({
    ...design,
    page: pageInSight(ref, design),
    guide: designGuideNow(ref.environmentId),
  });
}

/** The design in sight beside the conversation (`designSeen`), for a call from its box. */
export const DesignInSightContext = createContext<DesignTab | null>(null);
