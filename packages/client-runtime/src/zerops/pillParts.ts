/**
 * What a project's pill stands, part by part and slot by slot: the project, then its current Mate,
 * as the project holds the Mate. The project's part holds its name and, while the Merged gate
 * offers or runs a release, the release's mark; its version, its Board and Release itself stand in
 * the card it opens. The Mate's part holds its name and one count, its work In progress and In
 * review together; its crews' cluster and the side panel press follow it, as both are the Mate's.
 *
 * Each slot has one meaning in every state: the project's name slot holds its name, its mark stands
 * for that name once the name gives way, and the count stands only while it counts something.
 *
 * The part the person stands on (`here`) is lit: the project's on its pages and on its Board, the
 * Mate's in its conversation. Without a current Mate the Mate's part is absent.
 *
 * Pure: the bar draws this answer, each slot by its id, giving way at the fold it names.
 */
import type { MateBar, MateBarRelease } from "./mateBar.ts";
import type { PillFoldId } from "./pillFold.ts";

/** A place of a project the person may stand on. */
export type PillLevel = "mate" | "board" | "project";

/** The place the person stands on, or none of the three. */
export type PillHere = PillLevel | null;

/** What a slot is made for: it holds that and nothing else. */
export type PillSlotId =
  | "project-mark"
  | "project-name"
  | "release"
  | "release-steps"
  | "mate-name"
  | "work-count";

export interface PillSlot {
  readonly id: PillSlotId;
  /** The words it shows; a mark's are the name it stands for. */
  readonly words: string;
  /** It stands only once this fold lets go what it stands for; `null`: from the widest pill. */
  readonly comes: PillFoldId | null;
  /** It gives way at this fold; `null`: at no width. */
  readonly goes: PillFoldId | null;
}

export interface PillPart {
  readonly id: "project" | "mate";
  readonly here: boolean;
  readonly slots: ReadonlyArray<PillSlot>;
}

const slot = (
  id: PillSlotId,
  words: string,
  goes: PillFoldId | null,
  comes: PillFoldId | null = null,
): PillSlot => ({ id, words, comes, goes });

/**
 * The project's name, its mark in the name's place once the name gives way, and the release's
 * mark (the Merged gate's word for it) with its steps while a release runs.
 */
function projectSlots(name: string, release: MateBarRelease): ReadonlyArray<PillSlot> {
  const named = [
    slot("project-mark", name, null, "project-name"),
    slot("project-name", name, "project-name"),
  ];
  if (release.pill === null) return named;
  const mark = slot("release", release.pill.word, null);
  if (!release.pill.pulse || release.progress === null) return [...named, mark];
  const { done, total } = release.progress;
  return [...named, mark, slot("release-steps", `${String(done)}/${String(total)}`, null)];
}

/**
 * The Mate's name and its one count: the work it has In progress and In review, standing only once
 * it counts something, so work that comes opens it in place.
 */
function mateSlots(name: string, bar: MateBar): ReadonlyArray<PillSlot> {
  const count = (bar.inProgress?.length ?? 0) + (bar.inReview?.length ?? 0);
  return [
    slot("mate-name", name, "mate-name"),
    ...(count > 0 ? [slot("work-count", String(count), null)] : []),
  ];
}

/** The parts' one order, whichever of them stand: the project holds its Mate. */
const ORDER = ["project", "mate"] as const;

export function pillParts(input: {
  readonly here: PillHere;
  /** The current Mate's name; `null`: none stands for the project. */
  readonly mate: string | null;
  /** The project's name; `null` while it is not known: its part does not stand. */
  readonly project: string | null;
  readonly bar: MateBar;
}): ReadonlyArray<PillPart> {
  const { here, mate, project, bar } = input;
  return ORDER.flatMap((id): ReadonlyArray<PillPart> => {
    switch (id) {
      case "project":
        return project === null
          ? []
          : [
              {
                id,
                here: here === "project" || here === "board",
                slots: projectSlots(project, bar.release),
              },
            ];
      case "mate":
        return mate === null ? [] : [{ id, here: here === "mate", slots: mateSlots(mate, bar) }];
    }
  });
}
