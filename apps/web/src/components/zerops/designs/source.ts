/**
 * What a host hands the canvas: one design's files as they stand and the one way to write them.
 * The side panel makes one from the Mate's data (`useDesign`); the harness makes one in memory.
 */
import type { DesignRead, useDesignHands } from "~/zerops/designs/useDesign";

/** Someone working on a screen now: a Mate, a crewmate. */
export type DesignHand = ReturnType<typeof useDesignHands>[number];
/** On `conflict` somebody wrote first: the canvas makes its edit again on the files as they stand. */
export type DesignWriteAnswer = Awaited<ReturnType<DesignRead["write"]>>;
/** One file's new text and the revision it was made from. */
export type DesignEdit = Parameters<DesignRead["write"]>[0][number];

export interface DesignSource extends DesignRead {
  /** The design's folder: `app/design/checkout`. */
  readonly path: string;
  /** False for a person who may only look. */
  readonly mayEdit: boolean;
  readonly hands: ReadonlyArray<DesignHand>;
}
