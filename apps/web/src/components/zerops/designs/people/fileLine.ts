/**
 * One line for one file's happening, though two may tell it: the Mate's note of a change of the
 * person's that went with another's deletion (`gone`, `undone`), and the canvas's own of the same,
 * which can bring it back. Heard in either order within a moment, the canvas's line with its press
 * is the one line where it can bring it back; else the Mate's; else the canvas's, without a press.
 * A canvas line of another happening (a look taken, no deletion in it) swallows no deletion.
 */
export interface FileHeard {
  /** The Mate's line of what went, for this person, in this file. */
  readonly mate: string | null;
  /**
   * The canvas's own line, whether its press brings back what it names, and whether it tells a
   * deletion (its things gone), the happening the Mate's line tells.
   */
  readonly canvas: {
    readonly line: string;
    readonly backable: boolean;
    readonly gone: boolean;
  } | null;
}

/** What is heard of a file so far, with what comes now. */
export const heardOf = (was: FileHeard | null, now: Partial<FileHeard>): FileHeard => ({
  mate: now.mate ?? was?.mate ?? null,
  canvas: now.canvas ?? was?.canvas ?? null,
});

/** The one line said of a file: `offer`, the canvas's with its press; else `say`, or nothing. */
export function fileSaid({ mate, canvas }: FileHeard): {
  readonly say: string | null;
  readonly offer: boolean;
} {
  // The canvas's press tells the deletion itself: the one line. Of another happening (a look
  // taken), the Mate's line of the deletion is said beside it.
  if (canvas?.backable === true) return { say: canvas.gone ? null : mate, offer: true };
  if (mate !== null) return { say: mate, offer: false };
  return { say: canvas?.line ?? null, offer: false };
}

/**
 * A file's clashes split: what of the person's went with another's deletion (`gone`, `undone`),
 * which waits a moment for the canvas's own line, and the rest (both, kept, since, unplaced),
 * said as they come.
 */
export function wentApart<
  C extends {
    readonly kind: string;
    readonly lost: ReadonlyArray<{ readonly kind: string; readonly id: string }>;
  },
>(
  clashes: ReadonlyArray<C>,
  person: string | null,
): { readonly went: ReadonlyArray<C>; readonly rest: ReadonlyArray<C> } {
  const went = clashes.filter(
    (clash) =>
      (clash.kind === "gone" || clash.kind === "undone") &&
      clash.lost.some((one) => one.kind === "person" && one.id === person),
  );
  return { went, rest: clashes.filter((clash) => !went.includes(clash)) };
}
