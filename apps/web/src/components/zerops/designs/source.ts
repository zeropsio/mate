/**
 * What a host hands the canvas: one design's files as they stand and the one way to write them.
 * The side panel makes one from the Mate's data (`useDesign`); the harness makes one in memory.
 */
import type { DesignAppWrites } from "@t3tools/shared/design/model";

import type { DesignRead, useDesignHands, useMatesAtWork } from "~/zerops/designs/useDesign";

/**
 * Someone working on a screen now: a Mate, a crewmate, a subagent; another Mate's (`mate`), seen
 * by what it writes here (`theirHands`), which only its own Mate stops.
 */
export type DesignHand = ReturnType<typeof useDesignHands>[number] & {
  readonly mate?: string;
};
/** Another Mate of the organization at work now: its writes here are its hands. */
export type MateAtWork = ReturnType<typeof useMatesAtWork>[number];
export type { DesignHandStop } from "~/zerops/designs/useDesign";
/** On `conflict` somebody wrote first: the canvas makes its edit again on the files as they stand. */
export type DesignWriteAnswer = Awaited<ReturnType<DesignRead["write"]>>;
/** One file's new text and the revision it was made from. */
export type DesignEdit = Parameters<DesignRead["write"]>[0][number];

/** The design another one uses as its library, read as it stands: never written through here. */
export interface DesignLibrary extends Pick<DesignRead, "state" | "files" | "assets"> {
  /** Its folder's name beside the design that uses it: `brand`. */
  readonly name: string;
  readonly path: string;
}

export interface DesignSource extends DesignRead {
  /** The design's folder: `app/design/checkout`. */
  readonly path: string;
  /** The library its design.json names; absent or null for none. */
  readonly library?: DesignLibrary | null;
  /** False for a person who may only look. */
  readonly mayEdit: boolean;
  readonly hands: ReadonlyArray<DesignHand>;
  /** The organization's Mates at work now; absent: none known. Its own among them counts not. */
  readonly matesAtWork?: ReadonlyArray<MateAtWork>;
  /**
   * The files of the app the conversation's last turn wrote, once it ended: a linked component's
   * file or the theme's stylesheet among them is read again where it shows. Absent or null: none.
   */
  readonly appWrites?: DesignAppWrites | null;
  /** Its last save: when. Null: never saved; absent: not known yet. */
  readonly lastSave?: DesignLastSave | null;
  /**
   * What the conversation beside the canvas has its Mate do now, as its working card says it
   * (`handDoingWords`): its hand comes with the first word and says it. Absent or null: no turn.
   */
  readonly doing?: { readonly conversation: string; readonly words: string } | null;
  /**
   * Its Mate is away and has not read it once: the project's last save of it is being read through
   * HQ, is what stands (`state` is `saved`), or the project holds none to show. Absent otherwise.
   */
  readonly saved?: "reading" | "read" | "none";
}

export interface DesignLastSave {
  readonly at: string | null;
}
