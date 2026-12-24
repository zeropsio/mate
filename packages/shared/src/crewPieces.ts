/**
 * What a person counts as a crew's pieces: pieces of work. A review piece (one that `reviews`
 * another) lands nothing and is never counted, on the Board, the run card or a piece's sheet. The
 * Mate and every client count a run's pieces by this one rule (`crewTaskOfRun`), so no two places
 * say another number.
 *
 * Pure.
 */
import { CREW_NO_CODE_TASK_STATES, type CrewTaskState } from "@t3tools/contracts";

/** A piece of work the person counts; never a review of one. */
export const crewCountsAsPiece = (task: { readonly reviews?: string | undefined }): boolean =>
  task.reviews === undefined;

/** A piece no longer on a run's plan: dropped, or closed with no code to put in. */
export const crewOffPlan = (task: { readonly state: CrewTaskState }): boolean =>
  task.state === "discarded" || CREW_NO_CODE_TASK_STATES.has(task.state);

/**
 * Whether a task is of the run that began at `startedAt` (all times in milliseconds): made since,
 * or an earlier one it carries on, on the plan and not yet in the code when it began.
 */
export const crewTaskOfRun = (
  task: {
    readonly state: CrewTaskState;
    readonly createdAt: number;
    readonly landedAt: number | null;
  },
  startedAt: number,
): boolean =>
  task.createdAt >= startedAt ||
  (!crewOffPlan(task) &&
    (task.state !== "landed" || (task.landedAt !== null && task.landedAt >= startedAt)));

/**
 * What a crewmate at work is told of another's piece that went into the code its own goes into. The
 * Mate writes it for the agent, and a client reads the piece's title back out of it
 * (`crewLandedTitles`): only this module spells the sentence.
 */
export const crewLandedLine = (piece: {
  readonly handle: string;
  readonly number: number;
  readonly title: string;
}): string =>
  `Meanwhile @${piece.handle}'s piece ${piece.number} “${piece.title}” landed in the code your piece goes into.`;

/** The titles of the pieces `text` says went in, in its order (`crewLandedLine`). */
export const crewLandedTitles = (text: string): ReadonlyArray<string> =>
  [
    ...text.matchAll(
      /^Meanwhile @\S+'s piece \d+ “(.+)” landed in the code your piece goes into\.$/gmu,
    ),
  ].flatMap(([, title]) => title ?? []);
