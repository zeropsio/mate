/**
 * The trailers on commits the crew writes.
 *
 * A landing is one squash commit on the integration branch whose message ends
 * in one trailer paragraph: `Crew-Lane: <handle>` and `Crew-Assignment: <task>`.
 * Trailers survive HQ's squash merge, which copies them onto the squash it
 * writes on the integration branch, where shas do not; so the integration
 * branch is judged by content: every recorded landing's `Crew-Assignment:`
 * must stay in H's first-parent history, and reading one assignment makes a
 * landing idempotent.
 *
 * @module crewTrailers
 */

const LANE_TRAILER = "Crew-Lane";
export const ASSIGNMENT_TRAILER = "Crew-Assignment";
/** On every lane commit the engine writes: the operation whose step wrote it (`crew_operation`). */
export const OPERATION_TRAILER = "Crew-Operation";

/** A lane commit's message, its operation named in a trailer when it has one. */
export const operationMessage = (message: string, operation: string | undefined): string =>
  operation === undefined ? message : `${message}\n\n${OPERATION_TRAILER}: ${operation}`;

/** The landing's subject followed by its final trailer paragraph. */
export const landingMessage = (title: string, lane: string, assignment: string): string => {
  const subject = title.split("\n")[0]?.trim() || assignment;
  return `${subject}\n\n${LANE_TRAILER}: ${lane}\n${ASSIGNMENT_TRAILER}: ${assignment}`;
};
