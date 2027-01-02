/** Who lets a crew's finished pieces in, and who therefore sits in Reviews. */
import type { CrewLandingMode, CrewMemberKind } from "@t3tools/contracts";

/**
 * Who adds a finished piece to the Mate's code when the person picks nobody: the lead, after its
 * review, in a crew with a lead; the person, in a crew without one.
 */
export const crewDefaultLanding = (hasLead: boolean): CrewLandingMode =>
  hasLead ? "lead" : "person";

/**
 * The Mate's person as the crew's reviewer: only where each finished piece waits for them. With a
 * reader seated the reader reviews, and where the lead lands the pieces (or their check does) nobody
 * waits for the person, so they hold no seat. `landing` is the run's own; without a run, what one
 * would start with.
 */
export const crewReviewer = <Person>(
  person: Person | null,
  seats: ReadonlyArray<{ readonly kind: CrewMemberKind }>,
  landing?: CrewLandingMode,
): Person | null =>
  seats.some((seat) => seat.kind === "reader") ||
  (landing ?? crewDefaultLanding(seats.some((seat) => seat.kind === "lead"))) !== "person"
    ? null
    : person;
