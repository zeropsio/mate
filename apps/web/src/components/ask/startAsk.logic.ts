import {
  START_ASK_ACTIVITY_KIND,
  type StartAskActivityPayload,
} from "@t3tools/client-runtime/data";
import { openAcceptedVersionNumber } from "@t3tools/client-runtime/zerops";
import {
  startChangeAnswer,
  type OrchestrationThreadActivity,
  type StartAnswer,
  type StartAskValue,
  type TurnId,
} from "@t3tools/contracts";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

type CurrentChange = Pick<HqNavigationChange, "number" | "state" | "acceptedVersion">;

export function startAskRows(
  ask: StartAskValue,
  changes: ReadonlyArray<CurrentChange> | undefined,
) {
  const current =
    changes === undefined ? undefined : new Map(changes.map((row) => [row.number, row]));
  const likelyOf = (choice: "main" | number) => {
    const likely = ask.likely === choice;
    return { likely, reasonKey: likely ? ask.reason : undefined };
  };
  const rows = ask.candidates.map((candidate) => {
    const change = current?.get(candidate.number);
    const moved = current !== undefined && openAcceptedVersionNumber(change) !== candidate.version;
    return { ...candidate, ...likelyOf(candidate.number), moved };
  });
  const main = likelyOf("main");
  const confirmed = current !== undefined;
  const shape =
    !confirmed || rows.some((row) => row.moved) ? "moved" : rows.length === 1 ? "one" : "several";
  const answers: ReadonlyArray<StartAnswer> =
    shape === "moved" ? ["again"] : [...rows.map(startChangeAnswer), "main"];
  return { shape, rows, main, answers, confirmed };
}

export function startAskResponse(id: string, answer: StartAnswer): Record<string, StartAnswer> {
  return { [id]: answer };
}

export interface StartAskPlace extends StartAskActivityPayload {
  readonly turnId: TurnId;
  readonly createdAt: string;
  /**
   * The engine holds it open no more (answered, or closed): a record of what became of it, which
   * stands in its answer's card, where an open ask is a box of its own.
   */
  readonly settled: boolean;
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
  return (JSON.parse(key) as ReadonlyArray<Omit<StartAskPlace, "settled">>).map((ask) => ({
    ...ask,
    settled: ask.state !== "open",
  }));
}
