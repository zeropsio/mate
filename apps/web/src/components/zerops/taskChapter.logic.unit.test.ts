import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import { chapterStanding } from "@t3tools/client-runtime/zerops/work/workCard";
import type { MateTaskSource } from "@t3tools/contracts";
import type { HqAppTask, HqTaskProgressState } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import { chapterTaskKey } from "~/zerops/automatedMate.logic";
import { taskSession } from "~/zerops/taskSession.logic";
import { taskAskHeads, taskChapterPress } from "./taskChapter.logic.ts";

// witness: apps/web/src/components/zerops/taskChapter.logic.ts | return session.answered !== undefined && canMarkDone ? { kind: "done" } : null; → return session.answered !== undefined ? { kind: "done" } : null;
it("MN290: A task its Mate answered without a change offers its taker Mark done on its heading, and nobody else; breaks: a question task stays In progress with its only way to finish behind a hover menu, or a watcher is offered a press HQ refuses", () => {
  const press = (answered: boolean, canMarkDone: boolean) =>
    taskChapterPress(answered ? { answered: { yours: canMarkDone } } : {}, canMarkDone);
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

const FIRST: MateTaskSource = { kind: "board", putBy: "u-tova", title: "Show the shop's hours" };
const SECOND: MateTaskSource = { kind: "board", putBy: "u-tova", title: "Escape links in replies" };
const TAKEN: HqAppTask = {
  id: "task-first",
  title: FIRST.title,
  label: "the Board",
  url: null,
  mate: null,
  requestedBy: null,
  createdAt: "2026-12-03T09:00:00Z",
  startedAt: "2026-12-03T10:00:00Z",
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  state: "taken",
  ...hqFiled("task-first", FIRST.title, "taken"),
};

// witness: apps/web/src/zerops/taskSession.logic.ts | workingOnIt: input.working, → workingOnIt: input.working && input.current?.id === taskId,
it("MN382: A task a person took says it is being worked on in its chapter's heading while the conversation's run in its chapter is active, whichever task HQ names its Mate's newest, and says Replied with Mark done only once that run ended and no change is linked to it; breaks: a chapter its Mate is working in reads Replied because a task taken after it is the newest, or an answered task reads as worked on forever because HQ names it the newest", () => {
  const heading = (working: boolean, current: string) => {
    const session = taskSession({
      source: FIRST,
      taskId: TAKEN.id,
      current: { id: current, title: current, url: null },
      working,
      record: TAKEN,
      released: undefined,
      canStop: false,
      canMarkDone: true,
    });
    if (session.status === null) return null;
    return session.answered !== undefined
      ? { answered: true, press: taskChapterPress(session, true) }
      : { answered: false, said: chapterStanding(session)?.word };
  };
  expect({
    workingSecondNewest: heading(true, "task-second"),
    workingItNewest: heading(true, TAKEN.id),
    endedSecondNewest: heading(false, "task-second"),
    endedItNewest: heading(false, TAKEN.id),
  }).toEqual({
    workingSecondNewest: { answered: false, said: "In progress" },
    workingItNewest: { answered: false, said: "In progress" },
    endedSecondNewest: { answered: true, press: { kind: "done" } },
    endedItNewest: { answered: true, press: { kind: "done" } },
  });
});

// witness: apps/web/src/zerops/automatedMate.logic.ts | (message) => message.role === "user" && message.task !== undefined && message.queued !== true, → (message) => message.role === "user" && message.task !== undefined,
it("MN383: The task a conversation's run works on is the one whose brief opened the latest turn that started, never a task whose brief still waits behind that turn, and none where no task came; breaks: while a second task waits up next, the first task's chapter reads Replied though its Mate still works on it", () => {
  expect({
    second: chapterTaskKey([
      { role: "user", task: FIRST, taskId: TAKEN.id },
      { role: "assistant" },
      { role: "user", task: SECOND, taskId: "task-second", queued: true },
    ]),
    olderServer: chapterTaskKey([{ role: "user", task: FIRST }]),
    none: chapterTaskKey([{ role: "user" }, { role: "assistant" }]),
  }).toEqual({ second: TAKEN.id, olderServer: FIRST.title, none: null });
});

// witness: packages/client-runtime/src/zerops/work/taskWork.ts |     input.crew == null →     input.crew !== "working" && input.crew !== "waiting" && input.crew !== "paused"
it("MN429: A task a person took whose run in its chapter ended says Replied with Mark done only where no crew ran on it, as the Board files it: a crew working, waiting on someone, paused, stopped or finished says where the task stands itself; breaks: the chapter and the Board say Replied while Needs you says Accept the builder's work of the stopped run", () => {
  const press = (state: HqTaskProgressState) =>
    taskChapterPress(
      taskSession({
        source: FIRST,
        taskId: TAKEN.id,
        current: { id: TAKEN.id, title: FIRST.title, url: null },
        working: false,
        record: { ...TAKEN, progress: { state, done: 3, total: 7, at: "2026-12-03T10:30:00Z" } },
        released: undefined,
        canStop: false,
        canMarkDone: true,
      }),
      true,
    );
  expect({
    working: press("working"),
    waiting: press("waiting"),
    paused: press("paused"),
    finished: press("finished"),
    stopped: press("stopped"),
  }).toEqual({
    working: null,
    waiting: null,
    paused: null,
    finished: null,
    stopped: null,
  });
});

// witness: packages/client-runtime/src/zerops/work/taskWork.ts |     ? { yours: input.mayMarkDone } →     ? { yours: false }
it("MN536: A task its Mate answered without a change says Replied at In progress, waiting on the reader where they may mark it done, as the pill and the Board stand it, and in that stop's own ink for anyone else; breaks: the task sits In progress with nothing saying its next step is its taker's, or a colleague is asked for a Mark done HQ refuses them", () => {
  const standing = (canMarkDone: boolean) => {
    const said = chapterStanding(
      taskSession({
        source: FIRST,
        taskId: TAKEN.id,
        current: { id: TAKEN.id, title: FIRST.title, url: null },
        working: false,
        record: TAKEN,
        released: undefined,
        canStop: false,
        canMarkDone,
      }),
    );
    return said === null
      ? null
      : {
          stop: said.stop,
          replied: said.word === WORK_CARD_WORDS.replied,
          tone: said.tone,
          waits: said.waits,
        };
  };
  expect({ taker: standing(true), colleague: standing(false) }).toEqual({
    taker: { stop: 1, replied: true, tone: "attention", waits: true },
    colleague: { stop: 1, replied: true, tone: "busy", waits: false },
  });
});
