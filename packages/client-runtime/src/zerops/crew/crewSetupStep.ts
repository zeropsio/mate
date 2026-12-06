/**
 * A crew's one main press slot, as the Crew tab draws it under the crew's seats: before the crew is
 * created, *Create crew* (off until a builder sits) with Discard beside it; once created, the
 * set-up's steps (`processSteps` decides them) until every copy stands; then, where a lead sits,
 * *Give it a task* where its task will stand, and in a crew nobody leads nothing: each seat opens
 * its builder's conversation; while the crew works a task, that task and its meter; while its task
 * waits for the Mate's other crew, that task, Up next. And whether *Remove crew* may be pressed:
 * never while the crew has a task, at work or up next.
 *
 * Pure: every fact arrives from the crew home and the crew's snapshot.
 */
import type { CrewMemberKind } from "@t3tools/contracts";

/** The slot's content, by the step the crew is at. */
export type CrewSetupSlot =
  /** Not created yet: *Create crew*, live once a builder sits. */
  | { readonly kind: "create"; readonly live: boolean }
  /** Created, a copy still being made or failed: the set-up's steps. */
  | { readonly kind: "setup" }
  /** Free for a task, its copies standing and a lead to plan it: *Give it a task*. */
  | { readonly kind: "give" }
  /** At work on a task: the task and its meter. */
  | { readonly kind: "work" }
  /** Its task waits while another of the Mate's crews works: the task, Up next. */
  | { readonly kind: "up-next"; readonly task: string | null };

export interface CrewSetupStep {
  /** `null`: nothing stands in the slot. */
  readonly slot: CrewSetupSlot | null;
  /** *Remove crew* may be pressed: the crew stands and has no task. */
  readonly removable: boolean;
}

export interface CrewSetupInput {
  /** The crew stands: *Create crew* was pressed and the Mate applied it. */
  readonly created: boolean;
  /** Who sits, by seat: the crew home's members before it is created, its crewmates after. */
  readonly seats: ReadonlyArray<{ readonly kind: CrewMemberKind }>;
  /** A run is on, working a task. */
  readonly atWork: boolean;
  /** Every builder's copy of the code stands. */
  readonly ready: boolean;
  /** The task given while another crew worked, `undefined` when none waits (`null`: untitled). */
  readonly upNext?: string | null;
}

export function crewSetupStep(crew: CrewSetupInput): CrewSetupStep {
  if (!crew.created) {
    const live = crew.seats.some((seat) => seat.kind === "writer");
    return { slot: { kind: "create", live }, removable: false };
  }
  if (crew.atWork) return { slot: { kind: "work" }, removable: false };
  if (crew.upNext !== undefined) {
    return { slot: { kind: "up-next", task: crew.upNext }, removable: false };
  }
  if (!crew.ready) return { slot: { kind: "setup" }, removable: true };
  const led = crew.seats.some((seat) => seat.kind === "lead");
  return { slot: led ? { kind: "give" } : null, removable: true };
}
