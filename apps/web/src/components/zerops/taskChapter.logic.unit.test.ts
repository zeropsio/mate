import type { MateTaskSource } from "@t3tools/contracts";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";

import { chapterTaskKey } from "../../zerops/automatedMate.logic.ts";
import { taskSession } from "../../zerops/taskSession.logic.ts";
import { taskHeading } from "./projectAutomation/taskBoard.logic.ts";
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

// Tova took two tasks from the Board into her Mate Wren's one conversation: Wren works on the
// first; the second waits behind that turn. HQ names the second its Mate's newest task.
const FIRST: MateTaskSource = { kind: "board", putBy: "u-tova", title: "Show the shop's hours" };
const SECOND: MateTaskSource = { kind: "board", putBy: "u-tova", title: "Escape links in replies" };
const takenRecord = (id: string, startedAt: string | null): HqAppTask => ({
  id,
  title: id,
  label: "the Board",
  url: null,
  mate: null,
  requestedBy: null,
  createdAt: "2026-12-03T09:00:00Z",
  startedAt,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  state: "taken",
});
const newest = (id: string): HqNavigationMateTask => ({ id, title: id, url: null });

// witness: apps/web/src/zerops/taskSession.logic.ts |       workingOnIt: input.working, →       workingOnIt: input.working && input.current?.id === taskId,
it("MN382: A task a person took says it is being worked on in its chapter's heading while the conversation's run in its chapter is active, whichever task HQ names its Mate's newest, and says Answered with Mark done only once that run ended and no change is linked to it; breaks: a chapter its Mate is working in reads Answered because a task taken after it is the newest, or an answered task reads as worked on forever because HQ names it the newest", () => {
  const heading = (working: boolean, current: string) => {
    const session = taskSession({
      source: FIRST,
      taskId: "task-first",
      current: newest(current),
      working,
      record: takenRecord("task-first", "2026-12-03T10:00:00Z"),

      canStop: false,
    });
    if (session.status === null) return null;
    return session.answered === true
      ? { answered: true, press: taskChapterPress(session, false, true) }
      : { answered: false, tone: taskHeading(session.status, false).tone };
  };
  expect({
    workingSecondNewest: heading(true, "task-second"),
    workingItNewest: heading(true, "task-first"),
    endedSecondNewest: heading(false, "task-second"),
    endedItNewest: heading(false, "task-first"),
  }).toEqual({
    workingSecondNewest: { answered: false, tone: "working" },
    workingItNewest: { answered: false, tone: "working" },
    endedSecondNewest: { answered: true, press: { kind: "done" } },
    endedItNewest: { answered: true, press: { kind: "done" } },
  });
});

// witness: apps/web/src/zerops/taskSession.logic.ts | crew: record?.progress?.state, → crew: undefined,
it("MN429: A task a person took whose run in its chapter ended says Answered with Mark done only while its crew is not at it, as the Board files it: a crew working, waiting on someone or paused keeps the chapter from Answered, and a crew finished or stopped does not; breaks: the chapter asks for Mark done while the Board says the task's crew is still at it", () => {
  const answered = (state: "working" | "waiting" | "paused" | "finished" | "stopped") =>
    taskSession({
      source: FIRST,
      taskId: "task-first",
      current: newest("task-first"),
      working: false,
      record: {
        ...takenRecord("task-first", "2026-12-03T10:00:00Z"),
        progress: { state, done: 3, total: 7, at: "2026-12-03T10:30:00Z" },
      },
      canStop: false,
    }).answered === true;
  expect({
    working: answered("working"),
    waiting: answered("waiting"),
    paused: answered("paused"),
    finished: answered("finished"),
    stopped: answered("stopped"),
  }).toEqual({ working: false, waiting: false, paused: false, finished: true, stopped: true });
});

// witness: apps/web/src/zerops/automatedMate.logic.ts | (message) => message.role === "user" && message.task !== undefined && message.queued !== true, → (message) => message.role === "user" && message.task !== undefined,
it("MN383: The task a conversation's run works on is the one whose brief opened the latest turn that started, never a task whose brief still waits behind that turn, and none where no task came; breaks: while a second task waits up next, the first task's chapter reads Answered though its Mate still works on it", () => {
  expect({
    second: chapterTaskKey([
      { role: "user", task: FIRST, taskId: "task-first" },
      { role: "assistant" },
      { role: "user", task: SECOND, taskId: "task-second", queued: true },
    ]),
    olderServer: chapterTaskKey([{ role: "user", task: FIRST }]),
    none: chapterTaskKey([{ role: "user" }, { role: "assistant" }]),
  }).toEqual({ second: "task-first", olderServer: FIRST.title, none: null });
});
