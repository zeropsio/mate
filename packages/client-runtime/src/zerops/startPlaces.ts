/**
 * Where zcp may put new work (its start ask's `places`), as HQ's changes stand now.
 *
 * @module startPlaces
 */
import {
  startAnswerChange,
  startAnswerInto,
  startChangeAnswer,
  type StartAnswer,
  type StartPlace,
} from "@t3tools/contracts";
import { isActiveChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

export type StartPlaceChange = Pick<HqNavigationChange, "number" | "state" | "acceptedVersion"> &
  Partial<Pick<HqNavigationChange, "title" | "startPlace" | "acceptWish">>;

/** A Draft a place stood on that merged or closed since zcp asked. */
export interface StartPlaceGone {
  readonly number: number;
  readonly merged: boolean;
}

/**
 * A place zcp admits for the new work, as it stands now. `into` adds it to Draft `number`, whose
 * standing Accept (`accept`, absent for none) that work ends: `alone` leaves the merge to a person,
 * `merges` merges by itself once its build passes and `live` then goes live too; `unsaid` while HQ
 * has not said how far. `on` is a Draft of its own on that change's Accepted version, `waiting` while HQ says new work cannot
 * stand on it until a person Accepts its current revision; `main` starts from main, `without` the
 * Draft it will not show.
 */
export type StartPlaceRow =
  | {
      readonly kind: "into";
      readonly number: number;
      readonly answer: StartAnswer;
      readonly accept?: "alone" | "merges" | "live" | "unsaid";
    }
  | { readonly kind: "on"; readonly number: number; readonly answer: StartAnswer }
  | { readonly kind: "waiting"; readonly number: number }
  | {
      readonly kind: "main";
      readonly without: ReadonlyArray<number>;
      readonly answer: StartAnswer;
    };

const acceptReaches = { change: "alone", merge: "merges", live: "live" } as const;

/** How far a standing Accept goes; none where HQ names no wish, for then none stands. */
function acceptReach(wish: string | undefined) {
  if (wish === undefined) return undefined;
  return Object.hasOwn(acceptReaches, wish)
    ? acceptReaches[wish as keyof typeof acceptReaches]
    : "unsaid";
}

/**
 * zcp's places as they stand now (zcp decides which places HQ admits and their order; HQ says
 * where each change stands). A place on a change that merged or closed is a choice no more. A
 * Draft of its own on a change stands on the Accepted version HQ shows now, once HQ says new work
 * may stand on it (`startPlace` accepted); before that it waits. On a Draft over several code
 * repositories (`multi_repository`) no Accept makes one possible, so that place is no row. Where HQ
 * does not say, it stands where zcp put it: at a version zcp named, or waiting where zcp named none.
 */
export function startPlaceRows(
  places: ReadonlyArray<StartPlace>,
  changes: ReadonlyArray<StartPlaceChange> | undefined,
) {
  const current =
    changes === undefined ? undefined : new Map(changes.map((row) => [row.number, row]));
  const rows: Array<StartPlaceRow> = [];
  const gone: Array<StartPlaceGone> = [];
  for (const place of places) {
    if (place.place === "main") {
      rows.push({ kind: "main", without: place.without ?? [], answer: "main" });
      continue;
    }
    const now = current?.get(place.change);
    if (current !== undefined && (now === undefined || !isActiveChange(now.state))) {
      if (!gone.some((left) => left.number === place.change))
        gone.push({ number: place.change, merged: now?.state === "merged" });
      continue;
    }
    if (place.place === "into") {
      const accept = current === undefined ? "unsaid" : acceptReach(now?.acceptWish);
      rows.push({
        kind: "into",
        number: place.change,
        answer: `into:${place.change}`,
        ...(accept === undefined ? {} : { accept }),
      });
      continue;
    }
    if (now?.startPlace === "multi_repository") continue;
    // HQ's word when it gives one; without one the place stands where zcp put it.
    const standsOnAccepted =
      now?.startPlace === undefined ? place.version !== undefined : now.startPlace === "accepted";
    const version = standsOnAccepted ? (now?.acceptedVersion?.number ?? place.version) : undefined;
    rows.push(
      version === undefined
        ? { kind: "waiting", number: place.change }
        : {
            kind: "on",
            number: place.change,
            answer: startChangeAnswer({ number: place.change, version }),
          },
    );
  }
  const answers = rows.flatMap((row) => (row.kind === "waiting" ? [] : [row.answer]));
  return { rows, gone, answers };
}

/** The place a settled answer took, by the places zcp offered; none for an answer no place names. */
export function startPlaceAnswered(
  places: ReadonlyArray<StartPlace>,
  answer: string,
):
  | { readonly kind: "main" }
  | { readonly kind: "into"; readonly number: number }
  | { readonly kind: "on"; readonly number: number }
  | undefined {
  if (answer === "main")
    return places.some((p) => p.place === "main") ? { kind: "main" } : undefined;
  const into = startAnswerInto(answer);
  if (into !== undefined)
    return places.some((p) => p.place === "into" && p.change === into)
      ? { kind: "into", number: into }
      : undefined;
  const on = startAnswerChange(answer)?.number;
  return on !== undefined && places.some((p) => p.place === "on" && p.change === on)
    ? { kind: "on", number: on }
    : undefined;
}
