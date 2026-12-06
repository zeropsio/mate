/**
 * Choices among a Mate's several crews: the id a new crew is written under, the crewmates a seat
 * may take from the Mate's other crews, the crew the Mate's card offers for a task, and which crews
 * the Crew tab stands in full.
 *
 * Pure: every fact arrives from the crews' snapshots and the Mate's crewmates.
 */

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
