import {
  START_ASK_ACTIVITY_KIND,
  type StartAskActivityPayload,
} from "@t3tools/client-runtime/data";
import {
  startCandidateStanding,
  startPlaceAnswered,
  startPlaceRows,
  type StartPlaceChange,
} from "@t3tools/client-runtime/zerops";
import {
  startAnswerChange,
  startChangeAnswer,
  type OrchestrationThreadActivity,
  type StartAnswer,
  type StartAskValue,
  type TurnId,
} from "@t3tools/contracts";

type CurrentChange = StartPlaceChange & {
  readonly repos?: ReadonlyArray<{ readonly repo: string }>;
};
type Reason = NonNullable<StartAskValue["reason"]>;

/** A change the Mate may build on: one zcp offered, at the accepted version HQ shows now. */
interface StartAskRow {
  readonly number: number;
  readonly version: number;
  readonly title: string;
  readonly authorUserId: string | null;
  readonly acceptedAt: string;
  readonly answer: StartAnswer;
  /** The Mate's own pick among the choices, with its reason. */
  readonly suggested: boolean;
}

/** A change zcp offered that is a choice no more: main has it once merged, else it is not open. */
interface StartAskGone {
  readonly number: number;
  readonly title: string;
  readonly merged: boolean;
}

/**
 * The choices of a start question as they stand now. zcp says which changes are offered and in
 * which order; HQ says where each stands: an open one is offered at its accepted version of now,
 * which may be newer than the one zcp listed, and one that merged or closed is a choice no more.
 * Main is always a choice. Before HQ is read the choices are as zcp listed them. `changes` are the
 * application's: a starting version is of the card's repository, a place may be a Draft in another.
 */
export function startAskRows(
  ask: StartAskValue,
  changes: ReadonlyArray<CurrentChange> | undefined,
) {
  const here = changes?.filter(
    ({ repos }) => repos === undefined || repos.some(({ repo }) => repo === ask.repo),
  );
  const current = here === undefined ? undefined : new Map(here.map((row) => [row.number, row]));
  const rows: Array<StartAskRow> = [];
  const gone: Array<StartAskGone> = [];
  for (const candidate of ask.candidates) {
    const suggested = ask.likely === candidate.number;
    if (current === undefined) {
      rows.push({ ...candidate, answer: startChangeAnswer(candidate), suggested });
      continue;
    }
    const now = startCandidateStanding(current.get(candidate.number));
    if (now.kind !== "accepted") {
      gone.push({
        number: candidate.number,
        title: candidate.title,
        merged: now.kind === "merged",
      });
      continue;
    }
    const accepted = now.version;
    const version = { number: candidate.number, version: accepted.number };
    rows.push({
      ...version,
      title: accepted.title,
      authorUserId: candidate.authorUserId,
      acceptedAt: accepted.acceptedAt,
      answer: startChangeAnswer(version),
      suggested,
    });
  }
  const mainSuggested = ask.likely === "main";
  // The reason was the Mate's for its pick: it says nothing once that pick is no choice.
  const reason: Reason | undefined =
    mainSuggested || rows.some((row) => row.suggested) ? ask.reason : undefined;
  const placed = ask.places === undefined ? undefined : startPlaceRows(ask.places, changes);
  const answers: ReadonlyArray<StartAnswer> = placed?.answers ?? [
    ...rows.map((row) => row.answer),
    "main",
  ];
  return {
    rows,
    gone,
    mainSuggested,
    reason,
    answers,
    work: ask.work,
    places: placed === undefined ? undefined : { ...placed, why: ask.why },
  };
}

/** What a settled start question was answered with, by the choices zcp offered. */
export function startAskAnswered(
  ask: StartAskValue,
  answer: string,
):
  | { readonly kind: "main" }
  | { readonly kind: "change"; readonly title: string }
  | { readonly kind: "into"; readonly number: number }
  | { readonly kind: "on"; readonly number: number }
  | undefined {
  if (ask.places !== undefined) return startPlaceAnswered(ask.places, answer);
  if (answer === "main") return { kind: "main" };
  const change = startAnswerChange(answer);
  const candidate =
    change === undefined
      ? undefined
      : ask.candidates.find(({ number }) => number === change.number);
  return candidate === undefined ? undefined : { kind: "change", title: candidate.title };
}

export function startAskResponse(id: string, answer: StartAnswer): Record<string, StartAnswer> {
  return { [id]: answer };
}

export interface StartAskPlace extends StartAskActivityPayload {
  readonly turnId: TurnId;
  readonly createdAt: string;
}

/**
 * The thread's start asks as one string, so the conversation draws nothing new for a change
 * elsewhere in the thread.
 */
export function startAskPlacesKey(activities: ReadonlyArray<OrchestrationThreadActivity>): string {
  return JSON.stringify(
    activities.flatMap(({ kind, turnId, createdAt, payload }) =>
      kind === START_ASK_ACTIVITY_KIND && turnId !== null
        ? [{ ...(payload as StartAskActivityPayload), turnId, createdAt }]
        : [],
    ),
  );
}

/** The places back from their string: a card per ask. */
export function startAskPlaces(key: string): ReadonlyArray<StartAskPlace> {
  return JSON.parse(key) as ReadonlyArray<StartAskPlace>;
}
