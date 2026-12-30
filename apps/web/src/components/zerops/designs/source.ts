/**
 * What a host hands the canvas: one design's files as they stand and the one way to write them.
 * The side panel makes one from the Mate's data (`useDesign`); the harness makes one in memory.
 */
import type { MakingBox } from "~/zerops/made/madeStanding";
import type { DesignAppWrites } from "@t3tools/shared/design/model";

import type { DesignRead, DesignWritingRead, useDesignHands } from "~/zerops/designs/useDesign";

/**
 * Someone working on a screen now: a Mate, a crewmate, a subagent; another Mate's (`mate`), as
 * that Mate tells it to the design's room (`DesignSession.hearMates`), which only its own Mate stops.
 */
export type DesignHand = ReturnType<typeof useDesignHands>[number] & {
  readonly mate?: string;
};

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

/**
 * The pages agents' calls are writing now, by file, heard as they grow: a picture of the work under
 * way, never one of the design's files. `now` reads them; `hear` is told each change.
 */
export interface PagesWriting {
  readonly now: () => DesignWritingRead;
  readonly hear: (listener: () => void) => () => void;
}

export interface DesignSource extends DesignRead {
  /** The design's folder: `app/design/checkout`. */
  readonly path: string;
  /** The library its design.json names; absent or null for none. */
  readonly library?: DesignLibrary | null;
  /** False for a person who may only look. */
  readonly mayEdit: boolean;
  readonly hands: ReadonlyArray<DesignHand>;
  /** The pages agents are writing now; absent: none are told here (`PagesWriting`). */
  readonly writing?: PagesWriting;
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
  /**
   * What stands is the project's save while its Mate, up now, reads the design: its own read takes
   * over in one step, and editing begins with it. Absent otherwise.
   */
  readonly comes?: true;
  /** What the Mate makes into the design's boxes now, and what failed there until it is read. */
  readonly making?: ReadonlyArray<MakingBox>;
}

export interface DesignLastSave {
  readonly at: string | null;
}
