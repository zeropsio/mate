import { beforeEach, expect, it } from "vite-plus/test";

import { useComposerDraftStore } from "~/composerDraftStore";

import {
  newTaskDraftId,
  newTaskMadeBefore,
  sendNewTask,
  settleNewTask,
  writeNewTaskTitle,
} from "./newTaskDraft";

const board = newTaskDraftId("a-shop");
const drafts = () => useComposerDraftStore.getState();
const draft = () => drafts().getComposerDraft(board);

beforeEach(() => {
  drafts().clearComposerContent(board);
  drafts().setComposerTask(board, null);
  writeNewTaskTitle(board, "Fix the cart");
  drafts().setPrompt(board, "Every line has a total.");
});

// witness: apps/web/src/zerops/newTaskDraft.ts | if (stands) dropNewTask(draft); → if (true) dropNewTask(draft);
it("CDS-PUTCHANGED: A put the Board took takes its draft with it, unless it was changed since, which then is a task of its own; breaks: words written in another tab while HQ answers are gone, and the Board never had them", () => {
  const sent = sendNewTask(board)!;
  settleNewTask(board, sent);
  expect(draft()).toBeNull();

  writeNewTaskTitle(board, "Another");
  const again = sendNewTask(board)!;
  drafts().setPrompt(board, "Words added since.");
  settleNewTask(board, again);
  expect(draft()).toMatchObject({ prompt: "Words added since.", task: { title: "Another" } });
  expect(draft()?.task?.card).not.toBe(again.card);
});

// witness: apps/web/src/zerops/newTaskDraft.ts | if (held?.task?.card !== sent.card) return; → if (held?.task === undefined) return;
it("CDS-PUTOTHERBEGUN: A New task begun after a put went stays when that put's answer comes; breaks: HQ answers late and the next title and brief are gone", () => {
  const sent = sendNewTask(board)!;
  drafts().setComposerTask(board, null);
  writeNewTaskTitle(board, "Another");
  const another = draft()?.task;
  settleNewTask(board, sent);
  expect(draft()?.task).toEqual(another);
});

// witness: apps/web/src/zerops/newTaskDraft.ts | { ...held, card: randomUUID(), made: { appId, taskId, title, prompt } } → { ...held, made: { appId, taskId, title, prompt } }
it("CDS-PUTBEFORE: A card that had made its task before keeps the draft with the way to that task, under a card of its own; breaks: words changed after a lost answer are gone while the Board shows the old ones", () => {
  const sent = sendNewTask(board)!;
  newTaskMadeBefore(board, sent, { appId: "a-shop", taskId: "task-1" });
  expect(draft()).toMatchObject({
    prompt: "Every line has a total.",
    task: {
      title: "Fix the cart",
      made: { appId: "a-shop", taskId: "task-1", title: "Fix the cart" },
    },
  });
  expect(draft()?.task?.card).not.toBe(sent.card);
  sendNewTask(board);
  expect(draft()?.task?.made).toBeUndefined();
});
