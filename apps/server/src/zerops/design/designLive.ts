/**
 * A design's changes on their fast way between the project's Mates, decided: what one write is as a
 * frame HQ takes, and what a file another Mate wrote is to this folder. Pure.
 *
 * Git stays the only record. A frame can be lost, late, doubled or out of order, so a file is taken
 * only where it plainly follows what stands here; anything else waits for the next save, which knows
 * the whole history.
 */
import type { OpStep } from "@t3tools/shared/design/ops";
import type { DesignChangeDown, DesignChangeFile } from "@t3tools/shared/mateLink";

/** HQ's bounds on one change (mate-hq `spec/mate-link.md`, "Design changes"): past them it ends the link. */
const FILES_AT_MOST = 64;
const PATH_AT_MOST = 256;
const TEXT_BYTES_AT_MOST = 49_152;
const NAME_AT_MOST = 120;
const DESIGN_AT_MOST = 100;
/** The most designs one Mate names as open. */
export const OPEN_AT_MOST = 16;

const encoder = new TextEncoder();
/** What a text costs in a frame. */
const costOf = (value: unknown) => encoder.encode(JSON.stringify(value)).length;

/**
 * What a Mate names as open while it shows the project's list: HQ says what moved only to a Mate
 * that names one. No design has this name (`isDesignName`).
 */
export const LIST_OPEN = ".list";

/** Whether HQ takes a design by this name; one it does not is never told live. */
export const isLiveName = (design: string): boolean =>
  design.length <= DESIGN_AT_MOST && !/[/\p{Cc}]/u.test(design);

/** One file as a write left it: `text` null removed it. */
export interface LiveWrite {
  readonly path: string;
  /** What it held before, by the name git gives contents; null: it was not there. */
  readonly before: string | null;
  readonly was: string | null;
  readonly text: string | null;
  readonly blob: string | null;
  readonly by: { readonly userId: string; readonly name: string } | null;
  /** The steps the write told of this file, each with its own stamp; none where it did nothing to tell. */
  readonly steps: ReadonlyArray<OpStep>;
}

/**
 * One write's files as a frame carries them: each with its ops, and its text where that fits too.
 * `whole` false: a file goes with neither, or the write holds more than a frame may, so the design
 * is pushed at once for the others to read there.
 */
export const liveFiles = (
  writes: ReadonlyArray<LiveWrite>,
): { readonly files: ReadonlyArray<DesignChangeFile>; readonly whole: boolean } => {
  if (writes.length > FILES_AT_MOST || writes.some(({ path }) => path.length > PATH_AT_MOST))
    return { files: [], whole: false };
  let room = TEXT_BYTES_AT_MOST;
  const opsOf = (write: LiveWrite) =>
    write.steps.map(({ seat, clock, ops, saw }) => ({
      seat,
      clock,
      ops,
      ...(saw === undefined ? {} : { saw }),
    }));
  const opsCost = (write: LiveWrite) => (write.steps.length === 0 ? 0 : costOf(opsOf(write)));
  // The ops first, the smallest first; then the texts: one large screen goes by its ops or by git,
  // the small files beside it do not wait.
  const opsFit = new Set<LiveWrite>();
  for (const write of writes.toSorted((a, b) => opsCost(a) - opsCost(b))) {
    if (opsCost(write) > room) break;
    room -= opsCost(write);
    opsFit.add(write);
  }
  const fits = new Set<LiveWrite>();
  for (const write of writes.toSorted((a, b) => costOf(a.text ?? "") - costOf(b.text ?? ""))) {
    room -= costOf(write.text ?? "");
    if (room < 0) break;
    fits.add(write);
  }
  return {
    whole: writes.every(
      (write) => fits.has(write) || (opsFit.has(write) && write.steps.length > 0),
    ),
    files: writes.map((write): DesignChangeFile => {
      const { path, before, text, blob, by } = write;
      return {
        path,
        ...(text === null || blob === null
          ? { content: null }
          : fits.has(write)
            ? { content: text, blob }
            : { blob }),
        ...(opsFit.has(write) && write.steps.length > 0 ? { ops: opsOf(write) } : {}),
        ...(before === null ? {} : { base: before }),
        ...(by === null || by.name.trim() === ""
          ? {}
          : { by: { userId: by.userId, name: by.name.trim().slice(0, NAME_AT_MOST) } }),
      };
    }),
  };
};

/**
 * The steps of one file of another Mate's change, as they were made (SAVES-OPS.md §6): each keeps
 * its own seat and counter, so the save that holds it, a step that waits on what it made and an undo
 * that names it all find it here. A step of a seat that is not the sending Mate's own, or one of its
 * canvases', is no step of that Mate's and is left out. One with no ops stays: an undo its Mate
 * refused, or a step its canvas took back, is held as nothing, and a canvas that heard it whole ends
 * its wait when this Mate names it.
 */
export const heardSteps = (
  change: Pick<DesignChangeDown, "mate">,
  file: string,
  steps: ReadonlyArray<Omit<OpStep, "file">>,
): ReadonlyArray<OpStep> =>
  steps.flatMap(({ seat, clock, ops, saw }) =>
    seat === change.mate || seat.startsWith(`${change.mate}.`)
      ? [{ seat, clock, file, ops, ...(saw === undefined ? {} : { saw }) }]
      : [],
  );
