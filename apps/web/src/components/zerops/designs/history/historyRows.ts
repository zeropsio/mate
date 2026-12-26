/**
 * A design's one history, newest first: the changes its session holds (the person's own and
 * everybody's seen while it was open, each undoable by going there) over the states the project
 * saved. The session owns its steps, the project its states; this joins what each answers.
 */
import { sameDay } from "@t3tools/shared/dateWords";

import type { DesignChange } from "../designSession";

/** What of a saved state the join reads: which it is, when it began, whether it stands. */
interface Saved {
  readonly id: string;
  readonly from: string;
  readonly beside?: true | undefined;
}

export type DesignMoment<S extends Saved> =
  | {
      readonly kind: "step";
      readonly key: string;
      readonly change: DesignChange;
      /** Taken back, and made again by going there. */
      readonly undone: boolean;
    }
  | {
      readonly kind: "saved";
      readonly key: string;
      readonly sitting: S;
      /** The state the session's steps stand on: the design as it is, with none of them. */
      readonly ground: boolean;
    };

const madeAt = (change: DesignChange) => change.was?.at ?? change.at;

/**
 * Whose hand a step of the session is, by the name the session gives it: "You" for the person's
 * own, a hand's name, the Mate's for what its own agent wrote; null when nobody known made it.
 */
export const stepHand = (change: DesignChange, mate: string): string | null => {
  const first = change.was ?? change;
  return first.by ?? (first.agent ? mate : null);
};

/**
 * Whose work a step brought back takes along, by name, each once: whoever made a step standing
 * after it (`step` null: after none), the person's own aside. As `drewSince` is for a saved state.
 */
export function handsSince(
  undo: ReadonlyArray<DesignChange>,
  step: number | null,
  mate: string,
): ReadonlyArray<string> {
  const at = step === null ? -1 : undo.findIndex((change) => change.id === step);
  if (step !== null && at === -1) return [];
  return [
    ...new Set(
      undo.slice(at + 1).flatMap((change) => {
        const first = change.was ?? change;
        const hand = stepHand(change, mate);
        if (hand === "You") return [];
        return first.who?.map((one) => one.name) ?? (hand === null ? [] : [hand]);
      }),
    ),
  ];
}

const STEP = "step:";
/**
 * A look at the design right after a step of the session, null: before every step held. It is
 * that step's row's key, so the row it looks at is the one it names.
 */
export const stepLook = (change: number | null) =>
  `${STEP}${change === null ? "ground" : String(change)}`;
/** Which step a look is at (null: before every one); undefined for a saved state. */
export const stepOfLook = (id: string): number | null | undefined => {
  if (!id.startsWith(STEP)) return undefined;
  const rest = id.slice(STEP.length);
  return rest === "ground" ? null : Number(rest);
};

/**
 * `opened`: when the design was opened here. What the project saved since then is what the steps
 * above already say, one by one, so a state begun after it has no row of its own while they stand.
 */
export function designMoments<S extends Saved>(input: {
  readonly undo: ReadonlyArray<DesignChange>;
  readonly redo: ReadonlyArray<DesignChange>;
  readonly sittings: ReadonlyArray<S>;
  readonly opened: number;
}): ReadonlyArray<DesignMoment<S>> {
  const { undo, redo, sittings } = input;
  const steps = [
    ...redo.map((change) => ({ change, undone: true })),
    ...undo.toReversed().map((change) => ({ change, undone: false })),
  ];
  const since = Math.min(input.opened, ...steps.map(({ change }) => madeAt(change)));
  const saved =
    steps.length === 0 ? sittings : sittings.filter(({ from }) => Date.parse(from) <= since);
  const ground = saved.find((sitting) => sitting.beside !== true)?.id;
  return [
    ...steps.map((step) => ({
      kind: "step" as const,
      key: stepLook(step.change.id),
      ...step,
    })),
    ...saved.map((sitting) => ({
      kind: "saved" as const,
      key: `saved:${sitting.id}`,
      sitting,
      ground: sitting.id === ground,
    })),
  ];
}

/**
 * The row the design stands at. `looked`: the state on the canvas in its place. Else the
 * newest step not taken back, else the state the steps stand on.
 */
export function momentHere<S extends Saved>(
  rows: ReadonlyArray<DesignMoment<S>>,
  looked: string | null,
): DesignMoment<S> | undefined {
  if (looked !== null) {
    const step = stepOfLook(looked);
    if (step === null) return rows.find((row) => row.kind === "saved" && row.ground);
    return step === undefined
      ? rows.find((row) => row.kind === "saved" && row.sitting.id === looked)
      : rows.find((row) => row.key === looked);
  }
  return (
    rows.find((row) => row.kind === "step" && !row.undone) ??
    rows.find((row) => row.kind === "saved" && row.ground)
  );
}

/** When a saved state is of, as its group is headed. */
export function groupWord(at: number, now: number): string {
  if (at >= now || sameDay(at, now)) return "Today";
  return sameDay(at, now - 86_400_000) ? "Yesterday" : "Earlier";
}
