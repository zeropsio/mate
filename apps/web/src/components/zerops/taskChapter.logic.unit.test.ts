import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import { expect, it } from "vite-plus/test";

import { taskChapterPress } from "./taskChapter.logic.ts";

const CHANGE = { repo: "app", number: 3 };
const PR: HqPullRequest = {
  number: 12,
  url: "https://github.com/acme/app/pull/12",
  state: "open",
  checks: "passing",
};

// witness: apps/web/src/components/zerops/taskChapter.logic.ts | if (session.status !== "review") return null; → if (session.status === null) return null;
it("MN165: A task's heading offers Review only once the task is up for review: its change in Mate where the reader can open it, else its pull request while that is open; while its Mate works, waits on an answer or is done it offers no press; breaks: a heading offers Review of a change that is not up for review, or sends the reader to a closed pull request", () => {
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
