/**
 * Choices among a Mate's several crews: the id a new crew is written under, the crewmates a seat
 * may take from the Mate's other crews, the crew the Mate's card offers for a task, which crews
 * the Crew tab stands in full, how a crew holds a Board task, and the crews' runs a conversation
 * draws as cards of their own.
 *
 * Pure: every fact arrives from the crews' snapshots and the Mate's crewmates.
 */
import type { CrewSnapshot } from "@t3tools/contracts";

import { crewRunActive } from "./crewRunStanding.ts";

/**
 * How a crew holds a Board task, as its snapshot says: its start waits up next for it, which
 * *Put back* drops (`dropUpNext`), or its run that is on works it, which only its Stop ends;
 * `null` where it holds none.
 */
export type CrewTaskHeld =
  | { readonly kind: "up-next" }
  | { readonly kind: "run"; readonly runId: string }
  | null;

export function crewHoldOf(
  crew: Pick<CrewSnapshot, "upNext" | "run">,
  taskId: string,
): CrewTaskHeld {
  if (crew.upNext?.from?.task === taskId) return { kind: "up-next" };
  const run = crew.run;
  return crewRunActive(run) && run.from?.task === taskId ? { kind: "run", runId: run.id } : null;
}

/** A crew as a choice among the Mate's crews reads it. */
export interface CrewChoice {
  readonly id: string;
  /** Its run is on: a task given to it now, or to any other crew, waits up next. */
  readonly atWork: boolean;
  /** A task already waits for it. */
  readonly upNext: boolean;
  /** A lead sits: only a crew with one can be given a task. */
  readonly hasLead: boolean;
}

/**
 * The id a new crew is written under: never shown (its name is), so the first `crew<n>` from 2 no
 * crew of the Mate holds; it fits `CREW_ID_PATTERN`.
 */
export function newCrewId(taken: ReadonlyArray<string>): string {
  for (let count = 2; ; count += 1) {
    const id = `crew${count}`;
    if (!taken.includes(id)) return id;
  }
}

/**
 * Who a crew's "+" seat offers before New crewmate: the Mate's crewmates not seated in this crew
 * yet, in the Mate's order. A crewmate may sit in several crews.
 */
export function crewSeatCandidates<C extends { readonly handle: string }>(
  crewmates: ReadonlyArray<C>,
  seated: ReadonlyArray<string>,
): ReadonlyArray<C> {
  return crewmates.filter((crewmate) => !seated.includes(crewmate.handle));
}

/**
 * The crew the Mate's card offers for a task (*Use <crew>*): the first free crew with a lead and
 * nothing up next, else the first with a lead and nothing up next, whose task then waits; `null`
 * where no crew can take one.
 */
export function crewToUse(crews: ReadonlyArray<CrewChoice>): string | null {
  const takers = crews.filter((crew) => crew.hasLead && !crew.upNext);
  return (takers.find((crew) => !crew.atWork) ?? takers[0])?.id ?? null;
}

/** A crew as the Crew tab's fold reads it. */
export interface CrewInTab {
  readonly id: string;
  /** *Create crew* was pressed and the Mate applied it. */
  readonly created: boolean;
  /** Every builder's copy of the code stands. */
  readonly ready: boolean;
  /** Its run is on, working a task. */
  readonly atWork: boolean;
  /** A task waits for it while another crew works. */
  readonly upNext: boolean;
}

/** The crews the Crew tab stands in full, and those it folds to one row each, in the Mate's order. */
export interface CrewTabFold {
  readonly full: ReadonlyArray<string>;
  readonly folded: ReadonlyArray<string>;
}

/**
 * Which of a Mate's crews the Crew tab stands in full: the crew in view (the one the person opened,
 * else the newest), and every crew that is not free — not created yet, its copies not standing, at
 * work, or with a task up next. Each other crew is free, and folds under them to one row that opens
 * it. Crews arrive in the order they were made.
 */
export function crewTabFold(crews: ReadonlyArray<CrewInTab>, inView: string | null): CrewTabFold {
  const viewed = crews.some((crew) => crew.id === inView) ? inView : (crews.at(-1)?.id ?? null);
  const folds = (crew: CrewInTab) =>
    crew.id !== viewed && crew.created && crew.ready && !crew.atWork && !crew.upNext;
  return {
    full: crews.filter((crew) => !folds(crew)).map((crew) => crew.id),
    folded: crews.filter(folds).map((crew) => crew.id),
  };
}

/** A crew's run as the conversation it reports to draws it: a card of its own. */
export interface CrewRunHere {
  /** The run's id: its card's. */
  readonly runId: string;
  /** The crew it is of, as its feed is read (`""` for a Mate's one crew). */
  readonly crewId: string;
  /** The Board task it works, whose chapter holds its card; `null` for a run for no task. */
  readonly taskId: string | null;
  /** The crew's brief's title: the card's name while its Board task is unread or for a run for none. */
  readonly title: string;
  /** When it started: where its card stands in a conversation with no chapter for its task. */
  readonly startedAt: string;
}

/**
 * The crews' runs that stand as cards of their own in a conversation: each run that reports to it
 * (`from`) that no crew-run card started, as Give it a task starts one in the Mate's main
 * conversation. A run a card started stands in that card. The Mate's own turns, on the same task
 * or not, never stand for it: the crew's run is not the Mate's turn.
 */
export function crewRunsIn(
  crews: ReadonlyArray<{
    readonly crewId: string;
    readonly snapshot: Pick<CrewSnapshot, "run" | "crew"> | null;
  }>,
  conversationId: string,
): ReadonlyArray<CrewRunHere> {
  return crews.flatMap(({ crewId, snapshot }): ReadonlyArray<CrewRunHere> => {
    const run = snapshot?.run;
    if (run == null || run.ask !== undefined || run.from?.conversationId !== conversationId)
      return [];
    return [
      {
        runId: run.id,
        crewId,
        taskId: run.from.task ?? null,
        title: snapshot?.crew?.briefTitle ?? "",
        startedAt: run.startedAt,
      },
    ];
  });
}
