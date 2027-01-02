/**
 * A New task half written (`NewBoardTask`): a draft of the composer's store, one for each
 * application's Board and one for each crew it is written for, so a page left or reloaded keeps its
 * title, its brief and its pictures. It goes once the Board took it or its writer cancels it.
 */
import { useMemo } from "react";

import { DraftId } from "~/composerDraftId";
import {
  type ComposerImageAttachment,
  type ComposerTaskDraft,
  useComposerDraftStore,
  useComposerThreadDraft,
} from "~/composerDraftStore";
import { randomUUID } from "~/lib/utils";

import { draftStands, NO_TASK } from "./composerTask";

/** Where the New task of application `appId`, for its Board or for a crew, stands. */
export const newTaskDraftId = (appId: string, crewId?: string): DraftId =>
  DraftId.make(`board-task:${appId}${crewId === undefined ? "" : `:${crewId}`}`);

const drafts = () => useComposerDraftStore.getState();

/** Its title as it is written; the first of it mints the card its put is sent under. */
export function writeNewTaskTitle(draft: DraftId, title: string): void {
  drafts().setComposerTask(draft, (held) =>
    title === ""
      ? null
      : { ...(held ?? { ...NO_TASK, card: randomUUID() }), mode: "manual", title },
  );
}

/** What a press sent, by the card it went under. */
export interface SentNewTask {
  readonly card: string;
  readonly title: string;
  readonly brief: string;
  readonly images: ReadonlyArray<ComposerImageAttachment>;
}

/** The draft as its press sends it. */
export function sendNewTask(draft: DraftId): SentNewTask | null {
  const held = drafts().getComposerDraft(draft);
  if (held?.task === undefined) return null;
  const { made: _, ...task } = held.task;
  drafts().setComposerTask(draft, task);
  return { card: task.card, title: task.title, brief: held.prompt, images: held.images };
}

/** The card had made task `taskId` before this press: the draft stays, under a card of its own. */
export function newTaskMadeBefore(
  draft: DraftId,
  { card, title, brief: prompt }: SentNewTask,
  { appId, taskId }: { readonly appId: string; readonly taskId: string },
): void {
  drafts().setComposerTask(draft, (held) =>
    held?.card === card
      ? { ...held, card: randomUUID(), made: { appId, taskId, title, prompt } }
      : held,
  );
}

/** The Board took what was sent: it leaves the draft, which stays whole where it was changed since. */
export function settleNewTask(draft: DraftId, sent: SentNewTask): void {
  const held = drafts().getComposerDraft(draft);
  if (held?.task?.card !== sent.card) return;
  const { title, choice } = held.task;
  const stands = draftStands(
    { title: sent.title, prompt: sent.brief, images: sent.images, choice },
    { title, prompt: held.prompt, images: held.images, choice },
  );
  if (stands) dropNewTask(draft);
  else drafts().setComposerTask(draft, { ...held.task, card: randomUUID() });
}

/** The whole of it goes. */
export function dropNewTask(draft: DraftId): void {
  drafts().setComposerTask(draft, null);
  drafts().clearComposerContent(draft);
}

/** It as the dialog reads it; `card` is empty while it has no title. */
export function useNewTaskDraft(draft: DraftId): {
  readonly title: string;
  readonly brief: string;
  readonly card: string;
  /** The task an earlier press of these very words made. */
  readonly made: ComposerTaskDraft["made"];
} {
  const { prompt: brief, task } = useComposerThreadDraft(draft);
  return useMemo(() => {
    const { title, card, made } = task ?? NO_TASK;
    return {
      ...{ title, brief, card },
      made: made?.title === title && made.prompt === brief ? made : undefined,
    };
  }, [brief, task]);
}
