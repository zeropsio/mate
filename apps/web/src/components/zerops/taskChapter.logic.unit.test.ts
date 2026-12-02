import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import { expect, it } from "vite-plus/test";

import { taskAskHeads, taskChapterPress } from "./taskChapter.logic.ts";

const CHANGE = { repo: "app", number: 3 };
const PR: HqPullRequest = {
  number: 12,
  url: "https://github.com/acme/app/pull/12",
  state: "open",
  checks: "passing",
};

// witness: apps/web/src/components/zerops/taskChapter.logic.ts | if (session.status !== "review") return null; → if (session.status === null) return null;
it("MN165: A task's heading offers Review once its work has an open linked change: its change in Mate where the reader can open it, else its open pull request; while its Mate works, waits on an answer or is done it offers no Review press; breaks: a heading sends the reader to a closed pull request or offers Review where no open work remains", () => {
  const press = (
    status: "working" | "waiting" | "review" | "merged",
    change: typeof CHANGE | null,
    pullRequest: HqPullRequest | null,
    canOpenChange: boolean,
  ) => taskChapterPress({ status, change, pullRequest }, canOpenChange);
  expect({
    reviewChange: press("review", CHANGE, PR, true),
    reviewChangeNotOpenable: press("review", CHANGE, PR, false),
    reviewPullRequestOnly: press("review", null, PR, true),
    reviewPullRequestClosed: press("review", null, { ...PR, state: "closed" }, true),
    working: press("working", CHANGE, PR, true),
    waiting: press("waiting", CHANGE, null, true),
    merged: press("merged", CHANGE, { ...PR, state: "merged" }, true),
  }).toEqual({
    reviewChange: { kind: "change" },
    reviewChangeNotOpenable: { kind: "pull-request", url: PR.url },
    reviewPullRequestOnly: { kind: "pull-request", url: PR.url },
    reviewPullRequestClosed: null,
    working: null,
    waiting: null,
    merged: null,
  });
});

// witness: apps/web/src/components/zerops/taskChapter.logic.ts | if (session.answered === true && canMarkDone) return { kind: "done" }; → if (session.answered === true) return { kind: "done" };
it("MN290: A task its Mate answered without a change offers its taker Mark done on its heading, and nobody else; breaks: a question task stays In progress with its only way to finish behind a hover menu, or a watcher is offered a press HQ refuses", () => {
  const press = (answered: boolean, canMarkDone: boolean) =>
    taskChapterPress(
      { status: "taken", change: null, pullRequest: null, ...(answered ? { answered: true } : {}) },
      true,
      canMarkDone,
    );
  expect({
    taker: press(true, true),
    watcher: press(true, false),
    working: press(false, true),
  }).toEqual({ taker: { kind: "done" }, watcher: null, working: null });
});

// witness: apps/web/src/components/zerops/taskChapter.logic.ts | if (taskId !== null && here.has(taskId) && !heads.has(taskId)) heads.set(taskId, requestId); → if (taskId !== null && !heads.has(taskId)) heads.set(taskId, requestId);
it("MN342: A task proposed in a conversation and taken into that conversation's Mate is headed there by its proposal's card alone; a task taken in from anywhere else, or proposed here but taken by another Mate, is not; breaks: a conversation draws a second element for a task its proposal card already stands for, or a proposal card whose task went elsewhere says where that task stands as if it worked here", () => {
  const heads = taskAskHeads(
    [
      { requestId: "ask-taken-here", taskId: "t1" },
      { requestId: "ask-taken-elsewhere", taskId: "t2" },
      { requestId: "ask-not-put", taskId: null },
    ],
    ["t1", "t3", null],
  );
  expect(Object.fromEntries(heads)).toEqual({ t1: "ask-taken-here" });
});
