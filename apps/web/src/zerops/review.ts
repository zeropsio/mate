/**
 * Review: the one door to merging, landing, releasing and rolling back.
 *
 * The same act had five doors that behaved differently: the menu and a
 * change's page asked before merging, the "waiting on you to merge" banner,
 * the projects page and the Git tab merged on one click, rolling production
 * back asked nothing, and nowhere could a pull request's diff be read before
 * merging it. So every change, crew task and release now says *Review*, and
 * every one of those words opens the same surface, which carries the verb:
 * Merge, Land, Release or Roll back. Nothing moves from a row.
 *
 * This is the seam the surfaces call; the review's provider answers it.
 * Outside a provider (a harness, a test) opening a review does nothing.
 */
import type { ChangeSheetWrite } from "@t3tools/client-runtime/data/changeSheet";
import type { EnvironmentId } from "@t3tools/contracts";
import { createContext, useContext } from "react";

import type { QueuedDone, ReviewQueue } from "./reviewQueue.logic";

export type ReviewTarget =
  /** A change of a project's application, by its number there. */
  | {
      readonly kind: "change";
      readonly groupId: string;
      readonly number: number;
      /** How long its Mate's run worked to build it, where the conversation that opened it knows. */
      readonly builtMs?: number | undefined;
    }
  /**
   * What production would get from main: the next release; with a `tag`, a release HQ made, its
   * own sheet (what went out, when, Roll back…), as Live's door opens the live one.
   */
  | { readonly kind: "release"; readonly groupId: string; readonly tag?: string | undefined }
  /** Production back to an earlier release, named by its tag. */
  | { readonly kind: "rollback"; readonly groupId: string; readonly tag: string }
  /** A Board task, by HQ's id of it, in its application: its sheet over whatever page is open. */
  | { readonly kind: "task"; readonly groupId: string; readonly taskId: string }
  /** A crew task ready to land into its Mate's work, in the crew that holds it. */
  | {
      readonly kind: "crew-task";
      readonly environmentId: EnvironmentId;
      /** The crew that holds the task: its reads and presses reach that crew, never the Mate's first. */
      readonly crewId: string;
      readonly taskId: string;
    }
  /**
   * A task a crew takes in a conversation, by its card's key: the card expanded, drawn from the
   * answer its card publishes while it is shown (`crewTaskSheet.ts`).
   */
  | { readonly kind: "crew-card"; readonly key: string }
  /**
   * The task of a crew's run in no Draft and for no Board task, or of its start up next: its card
   * expanded, read off the crew's own feed, so it opens wherever its card is not shown.
   */
  | { readonly kind: "crew-run"; readonly environmentId: EnvironmentId; readonly crewId: string }
  /**
   * Work a Mate makes in a conversation that no Draft holds yet, by its card's key: the card
   * expanded, drawn from what its card hands it while it is shown (`draftlessPanel.ts`).
   */
  | { readonly kind: "making"; readonly key: string };

export interface OpenReviewOptions {
  /** What was pressed: the review opens from it, and focus returns to it. */
  readonly from?: HTMLElement | null | undefined;
  /**
   * The change review can open directly on a version or its Versions fold, or on what changed:
   * the description, its first file's diff and its checks (a work card's What changed).
   */
  readonly version?: number | undefined;
  readonly openFold?: "versions" | "what-changed" | undefined;
  /** The change review opens on its Drop's confirmation (a work card's Drop). */
  readonly confirmDrop?: ChangeSheetWrite | undefined;
  /** The change review opens on the list of whom to ask for its merge (a row's Ask for a merge). */
  readonly asksMerge?: true | undefined;
  /**
   * Several changes waiting for the same person, reviewed together in this order
   * (`reviewQueueOrder`): the review opens on `target` and steps through them.
   */
  readonly queue?: ReadonlyArray<Extract<ReviewTarget, { readonly kind: "change" }>> | undefined;
}

export type OpenReview = (target: ReviewTarget, options?: OpenReviewOptions) => void;

/** The words on every door: *Review*, *Review release* — never the review's own button's. */
export { REVIEW_RELEASE_LABEL } from "@t3tools/client-runtime/zerops/reviewVerdict";

const NO_REVIEW: OpenReview = () => {};

export const ReviewContext = createContext<OpenReview>(NO_REVIEW);

export function useOpenReview(): OpenReview {
  return useContext(ReviewContext);
}

/** What the open review shows, by its key (`reviewTargetKey`); none while it is closed. Its provider owns it. */
export const ShownReviewContext = createContext<string | null>(null);

/**
 * Closes the open review: a page's own sheet that opens over it takes its place, as one sheet
 * stands open at a time.
 */
export const CloseReviewContext = createContext<() => void>(() => {});

export function useCloseReview(): () => void {
  return useContext(CloseReviewContext);
}

/** What the open review shows, by its key; none while it is closed (`ShownReviewContext`). */
export function useShownReview(): string | null {
  return useContext(ShownReviewContext);
}

/** Whether the open review shows this: its card stands picked meanwhile. */
export function useReviewShows(target: ReviewTarget): boolean {
  return useContext(ShownReviewContext) === reviewTargetKey(target);
}

/**
 * The changes reviewed together in the open review, where it was opened on several: where the
 * person stands, a step to another queued change, and what the person did to one here.
 */
export interface ReviewQueueControl {
  readonly queue: ReviewQueue;
  readonly go: (target: Extract<ReviewTarget, { readonly kind: "change" }>) => void;
  readonly pressed: (
    target: Extract<ReviewTarget, { readonly kind: "change" }>,
    done: QueuedDone,
  ) => void;
}

export const ReviewQueueContext = createContext<ReviewQueueControl | null>(null);

/** The open review's queue; none where it shows one thing. */
export function useReviewQueue(): ReviewQueueControl | null {
  return useContext(ReviewQueueContext);
}

/** One key per thing under review, so two doors to it open one review. */
export function reviewTargetKey(target: ReviewTarget): string {
  switch (target.kind) {
    case "change":
      return `change:${target.groupId}#${String(target.number)}`;
    case "release":
      return target.tag === undefined
        ? `release:${target.groupId}`
        : `release:${target.groupId}:${target.tag}`;
    case "rollback":
      return `rollback:${target.groupId}:${target.tag}`;
    case "task":
      return `task:${target.groupId}:${target.taskId}`;
    case "crew-task":
      return `crew-task:${target.environmentId}:${target.crewId}:${target.taskId}`;
    case "crew-card":
      return `crew-card:${target.key}`;
    case "crew-run":
      return `crew-run:${target.environmentId}:${target.crewId}`;
    case "making":
      return `making:${target.key}`;
  }
}
