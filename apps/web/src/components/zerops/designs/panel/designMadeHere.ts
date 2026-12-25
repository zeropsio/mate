/**
 * A design opens on the canvas by itself only where this conversation's own turn works in it (its
 * calls name its `design/<name>` folder, reading or writing): one it makes new, or one that stands
 * already, asked for by name; a stranger's, another conversation's or a crewmate's never opens over
 * the one open here. It opens as a tab of its own, at once, unless the person is in the middle of
 * an edit by hand on the open design, or the panel is closed: then the chat's row is the way in.
 * Each design is decided once while its turn works in it: a person who goes to another meanwhile
 * stays there. Where the turn works in the open design too, another it reads (its library) is
 * no reason to leave it; of several, one that is no library opens first.
 */
export interface MadeHereInput {
  /**
   * The designs decided while the turn works in them: opened, or left to the chat's row; those it
   * worked in as the panel first read the list among them.
   */
  readonly decided: ReadonlySet<string>;
  readonly listed: ReadonlyArray<{ readonly path: string; readonly isLibrary?: true }>;
  /** The `design/<name>` folders this conversation's turn works in now (`turnDesignFolders`). */
  readonly turn: ReadonlyArray<string>;
  /** The design open on the canvas; null for none. */
  readonly open: string | null;
  /** The panel is open on a design. */
  readonly shown: boolean;
  /** The person is typing in a field or dragging on the open design. */
  readonly handsOn: boolean;
}

export function designMadeHere(input: MadeHereInput): {
  readonly open: string | null;
  /** Every design decided now: those the turn still works in. */
  readonly decided: ReadonlyArray<string>;
} {
  const inTurn = (path: string) =>
    input.turn.some((folder) => path === folder || path.endsWith(`/${folder}`));
  const kept = [...input.decided].filter(inTurn);
  const worked = input.listed.filter(({ path }) => inTurn(path));
  const fresh = worked.filter(({ path }) => !input.decided.has(path));
  // Working in the open design too, the turn only reads the others it names.
  const stays = worked.some(({ path }) => path === input.open);
  const goes = stays
    ? []
    : fresh
        .filter(({ path }) => path !== input.open)
        .toSorted((a, b) => Number(a.isLibrary === true) - Number(b.isLibrary === true));
  return {
    open: input.shown && !input.handsOn ? (goes[0]?.path ?? null) : null,
    decided: [...kept, ...fresh.map(({ path }) => path)],
  };
}
