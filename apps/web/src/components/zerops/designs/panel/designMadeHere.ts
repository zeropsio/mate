/**
 * A design opens on the canvas by itself only where this conversation's own turn works in it; a
 * stranger's, another conversation's or a crewmate's never opens over the one open here. Writing
 * decides first: the design the turn writes in opens over the open one, made new or standing,
 * whatever it reads beside it; the open one stays only where the turn writes in it (then nothing it
 * reads, a library or an example, takes the canvas). A design only read opens only where it is the
 * one the turn was asked about: it reads no other and writes nowhere yet; it gives way the moment
 * the turn writes in another. A design counts as written from the first letters its turn's call
 * writes in it, before its file lands (the list's `writing`), a new one too; and a design that comes
 * into the list while the turn works, named by its calls, is one the turn made. It opens as a tab of its
 * own, at once, unless the person is in the middle of an edit by hand on the open design, or the
 * panel is closed: then the chat's row is the way in. It opens only in the window whose words the
 * turn answers (sent from there, a queued message or a press's words too): any other window with
 * the conversation open, a second tab or somebody looking on, opens nothing and has it in the list
 * and on the answer's links. Each design is decided once while its turn works in it: a person who
 * goes to another meanwhile stays there.
 */
export interface MadeHereInput {
  /**
   * The designs decided while the turn works in them: opened, or left to the chat's row; those it
   * worked in as the panel first read the list among them.
   */
  readonly decided: ReadonlySet<string>;
  readonly listed: ReadonlyArray<{
    readonly path: string;
    readonly isLibrary?: true;
    /** The conversations whose call writes in it now (`DesignSummary.writing`). */
    readonly writing?: ReadonlyArray<string>;
  }>;
  /** This conversation. */
  readonly conversation: string;
  /** The `design/<name>` folders this conversation's turn works in now (`turnDesignFolders`). */
  readonly turn: {
    /** Those it writes in. */
    readonly wrote: ReadonlyArray<string>;
    /** Every one it names, read or written. */
    readonly named: ReadonlyArray<string>;
    /** The turn answers words sent from this window. */
    readonly sentHere: boolean;
  };
  /**
   * The designs the list held before the turn set to work, as this panel last saw it with no turn
   * at work: one listed since that the turn's calls name is the turn's own new design.
   */
  readonly stood: ReadonlySet<string>;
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
  /** What stood, for the next answer: the list as it stands while no turn works. */
  readonly stood: ReadonlySet<string>;
} {
  const among = (folders: ReadonlyArray<string>) => (path: string) =>
    folders.some((folder) => path === folder || path.endsWith(`/${folder}`));
  const writes = (design: MadeHereInput["listed"][number]) =>
    among(input.turn.wrote)(design.path) ||
    design.writing?.includes(input.conversation) === true ||
    (among(input.turn.named)(design.path) && !input.stood.has(design.path));
  const named = (path: string) =>
    among(input.turn.named)(path) ||
    input.listed.some((design) => design.path === path && writes(design));
  const written = input.listed.filter(writes);
  // Read alone: the one design the turn was asked about, while it writes nowhere.
  const asked =
    input.turn.wrote.length === 0 && written.length === 0 && input.turn.named.length === 1
      ? input.listed.filter(({ path }) => named(path))
      : [];
  const kept = [...input.decided].filter(named);
  const stays = written.some(({ path }) => path === input.open);
  const fresh = (stays ? [] : written.length > 0 ? written : asked).filter(
    ({ path }) => !input.decided.has(path) && path !== input.open,
  );
  const goes = fresh.toSorted(
    (a, b) => Number(a.isLibrary === true) - Number(b.isLibrary === true),
  );
  return {
    open: input.shown && !input.handsOn && input.turn.sentHere ? (goes[0]?.path ?? null) : null,
    decided: [...kept, ...fresh.map(({ path }) => path)],
    stood:
      input.turn.named.length === 0 && input.turn.wrote.length === 0
        ? new Set(input.listed.map(({ path }) => path))
        : input.stood,
  };
}
