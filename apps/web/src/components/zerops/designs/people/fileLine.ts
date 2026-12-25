/**
 * What a person is told of one file's happening, though two may know it: who deleted what of the
 * person's is the Mate's word (a `gone` or `undone` clash) and only the Mate's; the canvas's own
 * record of the person's work gives that line its press, the things matched by id, and tells
 * alone only what the Mate does not: a look or words of theirs somebody set otherwise after them,
 * a thing they deleted brought back. Heard in either order within a moment, then said.
 */
export interface FileHeard {
  /** The Mate's line of what of the person's went, and the things' ids (none from an older Mate). */
  readonly mate: { readonly line: string; readonly ids: ReadonlyArray<string> } | null;
  /** The canvas's own line of what was set otherwise, the things it names by id, and its press. */
  readonly canvas: {
    readonly line: string;
    readonly ids: ReadonlyArray<string>;
    readonly backable: boolean;
  } | null;
  /** The person's things the canvas saw deleted, by id, and whether bringing them back does that. */
  readonly back: { readonly ids: ReadonlyArray<string>; readonly backable: boolean } | null;
}

/** What is heard of a file so far, with what comes now. */
export const heardOf = (was: FileHeard | null, now: Partial<FileHeard>): FileHeard => ({
  mate: now.mate ?? was?.mate ?? null,
  canvas: now.canvas ?? was?.canvas ?? null,
  back: now.back ?? was?.back ?? null,
});

/**
 * The notes said of a file, once: the Mate's line, with the canvas's press where the canvas holds
 * every thing it names to bring back; the canvas's own line where it tells another happening, a
 * look of a thing the Mate says was deleted being none.
 */
export function fileSaid({ mate, canvas, back }: FileHeard): ReadonlyArray<{
  readonly of: "mate" | "canvas";
  readonly press: boolean;
}> {
  const gone = new Set(mate?.ids ?? []);
  const pressed =
    mate !== null &&
    back?.backable === true &&
    gone.size > 0 &&
    [...gone].every((id) => back.ids.includes(id));
  return [
    ...(mate === null ? [] : [{ of: "mate" as const, press: pressed }]),
    // One press a file: a second would take the first's place.
    ...(canvas === null || canvas.ids.some((id) => gone.has(id))
      ? []
      : [{ of: "canvas" as const, press: canvas.backable && !pressed }]),
  ];
}

/**
 * A file's clashes split: what of the person's went with another's deletion (`gone`, `undone`)
 * or was set otherwise after her (`after`), which waits a moment for what the canvas holds to
 * bring it back, and the rest (both at once, kept, since, unplaced), said as they come.
 */
export function wentApart<
  C extends {
    readonly kind: string;
    readonly after?: true;
    readonly lost: ReadonlyArray<{ readonly kind: string; readonly id: string }>;
  },
>(
  clashes: ReadonlyArray<C>,
  person: string | null,
): { readonly went: ReadonlyArray<C>; readonly rest: ReadonlyArray<C> } {
  const went = clashes.filter(
    (clash) =>
      (clash.kind === "gone" || clash.kind === "undone" || clash.after === true) &&
      clash.lost.some((one) => one.kind === "person" && one.id === person),
  );
  return { went, rest: clashes.filter((clash) => !went.includes(clash)) };
}
