import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import { chapterStanding } from "@t3tools/client-runtime/zerops/work/workCard";
import type { MateTaskSource } from "@t3tools/contracts";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import { chapterTaskKey } from "~/zerops/automatedMate.logic";
import { taskSession } from "~/zerops/taskSession.logic";
import { taskAskHeads, taskChapterPress, taskHeadWays } from "./taskChapter.logic.ts";

// witness: apps/web/src/components/zerops/taskChapter.logic.ts | return session.answered === true && canMarkDone ? { kind: "done" } : null; → return session.answered === true ? { kind: "done" } : null;
it("MN290: A task its Mate answered without a change offers its taker Mark done on its heading, and nobody else; breaks: a question task stays In progress with its only way to finish behind a hover menu, or a watcher is offered a press HQ refuses", () => {
  const press = (answered: boolean, canMarkDone: boolean) =>
    taskChapterPress(answered ? { answered: true } : {}, canMarkDone);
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

// witness: apps/web/src/zerops/taskSession.logic.ts |   const answered = record?.work?.ask?.kind === "mark-done"; →   const answered = record?.work?.ask != null;
it("MN382: A task a person took says Replied in its chapter's heading, waiting on the reader with Mark done, exactly while HQ asks its taker to mark it done, whether or not the conversation's run is active, and In progress otherwise; breaks: the chapter keeps its own guess of whether the Mate replied, and says Replied while Needs you, the pill and the Board say nothing, or the reverse", () => {
  const heading = (ask: NonNullable<HqAppTask["work"]["ask"]> | null, working: boolean) => {
    const session = taskSession({
      source: FIRST,
      taskId: TAKEN.id,
      current: { id: TAKEN.id, title: FIRST.title, url: null },
      working,
      record: { ...TAKEN, work: { ...TAKEN.work, ask } },
      released: undefined,
      canStop: false,
    });
    const said = chapterStanding(session);
    return {
      press: taskChapterPress(session, true),
      replied: said?.word === WORK_CARD_WORDS.replied,
      waits: said?.waits,
    };
  };
  const asked = { kind: "mark-done", since: "2026-12-03T10:20:00Z" } as const;
  expect({
    asked: heading(asked, false),
    askedWhileItRuns: heading(asked, true),
    notAsked: heading(null, false),
    anotherAsk: heading({ kind: "answer", since: "2026-12-03T10:20:00Z" }, false),
  }).toEqual({
    asked: { press: { kind: "done" }, replied: true, waits: true },
    askedWhileItRuns: { press: { kind: "done" }, replied: true, waits: true },
    notAsked: { press: null, replied: false, waits: false },
    anotherAsk: { press: null, replied: false, waits: false },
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

// witness: apps/web/src/components/zerops/taskChapter.logic.ts |     ...(input.done && input.press?.kind !== "done" →     ...(input.done
it("MN-HEADWAYS: A taken task's ways behind ··· are, each only where offered, Mark done unless it is the head's one press, Put back, Stop, Open on the Board, the chat it was put from, then where it came from and its pull request; breaks: Mark done stands twice on one card, or a way nobody may take is offered", () => {
  const ways = (press: "done" | null, offered: boolean) =>
    taskHeadWays({
      press: press === null ? null : { kind: press },
      done: true,
      release: offered,
      stop: false,
      board: true,
      chat: offered,
      links: [{ url: "https://github.com/shop/web/pull/14", words: "PR #14 on GitHub" }],
    }).map(({ way }) => way.kind);
  expect([ways(null, true), ways("done", false)]).toEqual([
    ["done", "release", "board", "chat", "link"],
    ["board", "link"],
  ]);
});
