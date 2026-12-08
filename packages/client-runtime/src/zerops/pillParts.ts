/**
 * What a project's pill stands, part by part and slot by slot: the levels first, the Mate's work,
 * then the Board everyone shares, then the project; Release follows the project's version as the
 * count of merged changes (Merged has no part of its own). The pill ends with its last context
 * part: the side panel press is not a part of it, it stands beside the pill.
 *
 * Each slot has one meaning in every state: the project's name slot holds its name, its mark stands
 * for that name once the name gives way, and the version slot holds the version production runs
 * (or the one on its way) or is not there at all. No slot ever holds what another was made for, so
 * a project with no version yet ends at its name, not at a version's place holding the name.
 *
 * The level the person stands on (`here`) is lit. There the Mate's press unfolds its work, the
 * Board holds nothing more, and the project's press goes to its Overview, where its places stand:
 * a popover never navigates (design system §7). Every other level's press goes there.
 * Without a current Mate the Mate's part is absent and the rest keep their order.
 *
 * Pure: the bar draws this answer, each slot by its id, giving way at the fold it names.
 */
import { barVersion, MATE_BAR_WORDS, type MateBar, type MateBarRelease } from "./mateBar.ts";
import { WORK_PHASE_WORDS } from "./phaseWords.ts";
import type { PillFoldId } from "./pillFold.ts";

/** A level of a project the pill names. */
export type PillLevel = "mate" | "board" | "project";

/** The level the person stands on, or none of the three. */
export type PillHere = PillLevel | null;

/** A level's press: unfolds what it holds, does nothing, or goes to it. */
export type PillPress = "unfold" | "none" | "go";

/** What a slot is made for: it holds that and nothing else. */
export type PillSlotId =
  | "mate-name"
  | "in-progress"
  | "in-progress-count"
  | "queued"
  | "in-review"
  | "in-review-count"
  | "board-word"
  | "board-count"
  | "project-mark"
  | "project-name"
  | "version"
  | "release-word"
  | "release-count"
  | "release-steps";

export interface PillSlot {
  readonly id: PillSlotId;
  /** The words it shows; a mark's are the name it stands for. */
  readonly words: string;
  /** It stands only once this fold lets go what it stands for; `null`: from the widest pill. */
  readonly comes: PillFoldId | null;
  /** It gives way at this fold; `null`: at no width. */
  readonly goes: PillFoldId | null;
  /** A version on its way: the chip wears the working mark. */
  readonly coming: boolean;
}

export interface PillLevelPart {
  readonly id: PillLevel;
  readonly here: boolean;
  readonly press: PillPress;
  readonly slots: ReadonlyArray<PillSlot>;
}

export interface PillReleasePart {
  readonly id: "release";
  readonly release: MateBarRelease;
  readonly slots: ReadonlyArray<PillSlot>;
}

export type PillPart = PillLevelPart | PillReleasePart;

/** What it holds when the person stands on it. */
const UNFOLDS: Readonly<Record<PillLevel, PillPress>> = {
  mate: "unfold",
  board: "none",
  project: "go",
};

/** The parts' one order, whichever of them stand. */
const ORDER = ["mate", "board", "project", "release"] as const;

const slot = (
  id: PillSlotId,
  words: string,
  goes: PillFoldId | null,
  comes: PillFoldId | null = null,
): PillSlot => ({ id, words, comes, goes, coming: false });

/** A count's figure, where it counts something. */
const figure = (id: PillSlotId, count: number): ReadonlyArray<PillSlot> =>
  count > 0 ? [slot(id, String(count), null)] : [];

/** The Mate's name, and its two stops once either has something. */
function mateSlots(name: string, bar: MateBar): ReadonlyArray<PillSlot> {
  const inProgress = bar.inProgress?.length ?? 0;
  const inReview = bar.inReview?.length ?? 0;
  if (inProgress + inReview + bar.queued === 0) return [slot("mate-name", name, "mate-name")];
  return [
    slot("mate-name", name, "mate-name"),
    slot("in-progress", WORK_PHASE_WORDS[1], "stop-names"),
    ...figure("in-progress-count", inProgress),
    ...(bar.queued > 0 ? [slot("queued", `+${String(bar.queued)}`, "queued")] : []),
    slot("in-review", WORK_PHASE_WORDS[2], "stop-names"),
    ...figure("in-review-count", inReview),
  ];
}

/** The project's name, its mark in the name's place once the name gives way, and its version. */
function projectSlots(name: string, bar: MateBar): ReadonlyArray<PillSlot> {
  const version = barVersion(bar);
  const mark = slot("project-mark", name, null, "project-name");
  const named = slot("project-name", name, "project-name");
  if (version === null) return [mark, named];
  return [mark, named, { ...slot("version", version.tag, "version"), coming: version.coming }];
}

/** Release: its word and count while merged changes wait, its steps while it runs, its failure. */
function releaseSlots(release: MateBarRelease): ReadonlyArray<PillSlot> {
  switch (release.kind) {
    case "none":
      return [];
    case "ready":
      return [
        slot("release-word", MATE_BAR_WORDS.release, "release-word"),
        slot("release-count", String(release.count), null),
      ];
    case "failed":
      return [slot("release-word", MATE_BAR_WORDS.releaseFailed, "release-word")];
    case "releasing":
      return release.progress === null
        ? []
        : [
            slot(
              "release-steps",
              `${String(release.progress.done)}/${String(release.progress.total)}`,
              null,
            ),
          ];
  }
}

export function pillParts(input: {
  readonly here: PillHere;
  /** The current Mate's name; `null`: none stands for the project. */
  readonly mate: string | null;
  /** The project's name; `null` while it is not known: its part does not stand. */
  readonly project: string | null;
  readonly bar: MateBar;
}): ReadonlyArray<PillPart> {
  const { here, mate, project, bar } = input;
  const level = (id: PillLevel, slots: ReadonlyArray<PillSlot>): PillLevelPart => ({
    id,
    here: here === id,
    press: here === id ? UNFOLDS[id] : "go",
    slots,
  });
  return ORDER.flatMap((id): ReadonlyArray<PillPart> => {
    switch (id) {
      case "mate":
        return mate === null ? [] : [level("mate", mateSlots(mate, bar))];
      case "board":
        return [
          level("board", [
            slot("board-word", MATE_BAR_WORDS.board, "board-word"),
            ...figure("board-count", bar.board ?? 0),
          ]),
        ];
      case "project":
        return project === null ? [] : [level("project", projectSlots(project, bar))];
      case "release":
        return [{ id, release: bar.release, slots: releaseSlots(bar.release) }];
    }
  });
}
