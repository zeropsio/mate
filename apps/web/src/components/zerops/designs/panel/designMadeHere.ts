/**
 * A design new to the list opens on the canvas by itself only where this conversation's own turn
 * made it (its calls name its `design/<name>` folder): a stranger's, another conversation's or a
 * crewmate's never opens over the one open here. It opens as a tab of its own, at once, unless the
 * person is in the middle of an edit by hand on the open design, or the panel is closed: then the
 * chat's row is the way in. Each new design is decided once, the moment its turn names it.
 */
export interface MadeHereInput {
  /** The designs listed when the panel first read them: none of them is new. */
  readonly first: ReadonlySet<string>;
  /** New designs already decided: opened, or left to the chat's row. */
  readonly decided: ReadonlySet<string>;
  readonly listed: ReadonlyArray<string>;
  /** The `design/<name>` folders this conversation's turn works in now (`turnDesignFolders`). */
  readonly turn: ReadonlyArray<string>;
  /** The panel is open on a design. */
  readonly shown: boolean;
  /** The person is typing in a field or dragging on the open design. */
  readonly handsOn: boolean;
}

export function designMadeHere(input: MadeHereInput): {
  readonly open: string | null;
  readonly decided: ReadonlyArray<string>;
} {
  const made = input.listed.filter(
    (path) =>
      !input.first.has(path) &&
      !input.decided.has(path) &&
      input.turn.some((folder) => path === folder || path.endsWith(`/${folder}`)),
  );
  return { open: input.shown && !input.handsOn ? (made[0] ?? null) : null, decided: made };
}
