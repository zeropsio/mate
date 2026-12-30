import { MessageId, TurnId } from "@t3tools/contracts";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import { boardAskPlaces } from "../zerops/board/boardAsk.logic";
import {
  ANY_MATE_NORMAL,
  boardPutsHere,
  composerModeChip,
  composerModeEntries,
  manualTaskPut,
  manualTaskResult,
  putAtItem,
  taskModeExit,
  type BoardPutHere,
} from "~/zerops/composerTask";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import { turnRunCards } from "./__fixtures__/runCards";

// Mara's Moss sits in the plant shop's application with Wren; she writes in conversation c-moss.
const FROM = { mateProjectId: "p-moss", conversationId: "c-moss" } as const;

const task = (id: string, createdAt: string, source: HqAppTask["source"]): HqAppTask => ({
  id,
  title: `Task ${id}`,
  state: "queued",
  label: "a conversation",
  url: null,
  mate: null,
  requestedBy: null,
  createdAt,
  startedAt: null,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  ...hqFiled(id, `Task ${id}`, "queued"),
  ...(source === undefined ? {} : { source }),
});
const fromHere = { kind: "conversation", putBy: "u-mara", ...FROM, title: "From Moss" } as const;

// witness: apps/web/src/zerops/composerTask.ts |         taskChoices: true, →         taskChoices: false,
it("CS46: The composer's mode menu offers Chat, a task its Mate writes and a task as written, each with its line, and who takes it and Urgent only for a task as written, whose chip names a taker or Urgent chosen; breaks: the taker and Urgent stand for a task the Mate writes, whose proposal cannot carry them, or a chosen taker is hidden before Put on board", () => {
  expect(composerModeEntries("Moss").map((entry) => [entry.mode, entry.label])).toEqual([
    ["chat", "Chat"],
    ["auto", "Task: Moss writes it"],
    ["manual", "Task: exactly as I write it"],
  ]);
  const chosen = { forMate: "p-wren", urgent: true };
  expect(composerModeChip("chat", "Moss", chosen)).toEqual({
    label: "Chat",
    taskChoices: false,
    forMate: null,
    urgent: false,
  });
  expect(composerModeChip("auto", "Moss", chosen)).toEqual({
    label: "Task · Moss writes it",
    taskChoices: false,
    forMate: null,
    urgent: false,
  });
  expect(composerModeChip("manual", "Moss", chosen)).toEqual({
    label: "Task · as written",
    taskChoices: true,
    forMate: "p-wren",
    urgent: true,
  });
});

// witness: apps/web/src/zerops/composerTask.ts | title: reason === "put" ? "" : title, → title: "",
it("CS-KEEPTITLE: Choosing Chat or sending an automatic task keeps the manual title until its own task goes on the Board", () => {
  const title = "Fix the cart";
  expect(
    (["chat", "auto", "put"] as const).map((reason) => taskModeExit(title, reason).title),
  ).toEqual([title, title, ""]);
});

// witness: apps/web/src/zerops/composerTask.ts |       ...(input.choice.forMate === null ? {} : { forMate: input.choice.forMate }), →       ...(input.choice.forMate === null ? {} : {}),
it("CS47: A task put as written goes from its conversation, or from none when the Board's New task puts it, with its title on one line and its text as the brief, naming the Mate chosen to take it and Urgent, and neither where Any Mate and normal stood; breaks: the For or Urgent choice is lost, or every task is put for one Mate", () => {
  expect(
    manualTaskPut({
      title: "  Show stock\n levels  ",
      brief: " Every product page says how many are left. ",
      over: 0,
      from: FROM,
      choice: { forMate: "p-wren", urgent: true },
    }),
  ).toEqual({
    kind: "ready",
    request: {
      title: "Show stock levels",
      brief: "Every product page says how many are left.",
      from: FROM,
      forMate: "p-wren",
      urgent: true,
    },
  });
  expect(
    manualTaskPut({
      title: "Fix",
      brief: "the cart",
      over: 0,
      from: FROM,
      choice: ANY_MATE_NORMAL,
    }),
  ).toEqual({
    kind: "ready",
    request: { title: "Fix", brief: "the cart", from: FROM },
  });
  expect(
    manualTaskPut({ title: "Fix", brief: "the cart", over: 0, choice: ANY_MATE_NORMAL }),
  ).toEqual({ kind: "ready", request: { title: "Fix", brief: "the cart" } });
});

// witness: apps/web/src/zerops/composerTask.ts | made.title !== request.title || →
it("CS-PUTREVISIONS: A reply to a repeated put clears only the title, brief and pictures it confirms, keeping edits made before or during the retry", () => {
  const request = { title: "Fix the cart", brief: "Show the total" };
  const draft = { prompt: request.brief, images: [] };
  const picture = { id: "1" };
  const illustrated = { prompt: "Show the total\n[Picture 1]", images: [picture] };
  const sentBrief = "Show the total\n![Picture 1](/new)";
  const answer = { title: request.title, brief: sentBrief, sentBrief };
  const withPicture = { ...request, brief: illustrated.prompt };
  expect([
    manualTaskResult(request, null, draft, draft),
    manualTaskResult(request, request, draft, draft),
    manualTaskResult(request, { ...request, title: "Fix" }, draft, draft),
    manualTaskResult(request, { ...request, brief: "Show the tax" }, draft, draft),
    manualTaskResult(request, { title: request.title }, draft, draft),
    manualTaskResult(request, request, draft, { ...draft, prompt: "Show shipping" }),
    manualTaskResult(withPicture, answer, illustrated, illustrated),
    manualTaskResult(
      withPicture,
      { ...answer, brief: "Show the total\n![Picture 1](/old)" },
      illustrated,
      illustrated,
    ),
    manualTaskResult(withPicture, answer, illustrated, { ...illustrated, images: [{ id: "2" }] }),
  ]).toEqual([
    "pending",
    "accepted",
    "different",
    "different",
    "different",
    "different",
    "accepted",
    "different",
    "different",
  ]);
});

// witness: apps/web/src/zerops/composerTask.ts | ? "unverified" → ? "accepted"
it("CS-PUTPICTURES: A repeated put with a new upload path leaves the picture unverified unless the Board confirms that path", () => {
  const picture = { id: "1", file: new Uint8Array([1, 2, 3]) };
  const request = { title: "Fix the cart", brief: "Show the total\n[Picture 1]" };
  const draft = { prompt: request.brief, images: [picture] };
  const path = "/api/apps/11111111-1111-4111-8111-111111111111/tasks/attachments/";
  const first = `Show the total\n![Picture 1](${path}22222222-2222-4222-8222-222222222222)`;
  const sentBrief = `Show the total\n![Picture 1](${path}33333333-3333-4333-8333-333333333333)`;
  const answer = { title: request.title, brief: first, sentBrief };
  expect([
    manualTaskResult(request, null, draft, draft),
    manualTaskResult(request, answer, draft, draft),
    manualTaskResult(request, { ...answer, brief: sentBrief }, draft, draft),
    manualTaskResult(request, { ...answer, brief: first.replace("total", "tax") }, draft, draft),
    manualTaskResult(request, { ...answer, brief: "Show the total" }, draft, draft),
    manualTaskResult(request, answer, draft, { ...draft, images: [] }),
  ]).toEqual(["pending", "unverified", "accepted", "different", "different", "different"]);
});

// witness: apps/web/src/zerops/composerTask.ts | (made.urgent !== undefined && made.urgent !== (request.urgent ?? false)) || →
it("CS-PUTCHOICES: A repeated put keeps the draft when the Board reports a different For or Urgent choice", () => {
  const request = { title: "Fix the cart", brief: "Show the total" };
  const draft = { prompt: request.brief, images: [] };
  const chosen = { ...request, forMate: "1", urgent: true };
  const normal = { ...request, forMate: null, urgent: false };
  expect([
    manualTaskResult(chosen, chosen, draft, draft),
    manualTaskResult(chosen, { ...chosen, forMate: "2" }, draft, draft),
    manualTaskResult(chosen, { ...chosen, forMate: null }, draft, draft),
    manualTaskResult(chosen, { ...chosen, urgent: false }, draft, draft),
    manualTaskResult(request, normal, draft, draft),
    manualTaskResult(request, { ...normal, forMate: "1" }, draft, draft),
    manualTaskResult(request, { ...normal, urgent: true }, draft, draft),
    manualTaskResult(chosen, request, draft, draft),
  ]).toEqual([
    "accepted",
    "different",
    "different",
    "different",
    "accepted",
    "different",
    "different",
    "accepted",
  ]);
});

// witness: apps/web/src/zerops/composerTask.ts |       ...(input.take === undefined ? {} : { take: input.take }), →
it("CS-CREWTAKE: A New task written for a crew names the crew's take in its own put; breaks: the task goes on the Board and a tab closed before the second write leaves it there with nobody on it", () => {
  const take = {
    mateProjectId: "p-wren",
    crew: {
      crewId: "crew2",
      start: { stopAtUsagePercent: 80, landing: "lead", devGrant: true },
    },
  } as const;
  expect(
    manualTaskPut({
      title: "Fix",
      brief: "the cart",
      over: 0,
      choice: { forMate: "p-wren", urgent: false },
      take,
    }),
  ).toEqual({
    kind: "ready",
    request: { title: "Fix", brief: "the cart", forMate: "p-wren", take },
  });
});

// witness: apps/web/src/zerops/composerTask.ts |   if (waits !== null) return { kind: "blocked", reason: waits }; →
it("CS-PUT-WHOLE: A task as written is not put while a picture of it is still being made, nor with anything but pictures beside its text, and the press says why; breaks: what a person cropped out of a picture reaches the Board, or a file, a Terminal passage or a review comment they attached is gone and the Board never had it", () => {
  const put = (extra: Partial<Parameters<typeof manualTaskPut>[0]>) =>
    manualTaskPut({
      title: "Fix",
      brief: "the cart",
      over: 0,
      from: FROM,
      choice: ANY_MATE_NORMAL,
      ...extra,
    });
  expect([
    put({ waits: "Picture still preparing" }),
    put({ besidePictures: 1 }),
    put({ waits: null, besidePictures: 0 }).kind,
  ]).toEqual([
    { kind: "blocked", reason: "Picture still preparing" },
    { kind: "blocked", reason: "Only pictures go with a task." },
    "ready",
  ]);
});

// witness: apps/web/src/zerops/composerTask.ts |   if (brief === "") return { kind: "blocked", reason: "Say how it should be done." }; →   if (brief === " ") return { kind: "blocked", reason: "Say how it should be done." };
it("CS48: A task as written is not put without its title, without its text, or past what a brief holds; breaks: an empty or cut task lands on the Board", () => {
  const put = (title: string, brief: string, over = 0) =>
    manualTaskPut({ title, brief, over, from: FROM, choice: ANY_MATE_NORMAL }).kind;
  expect([put(" ", "the cart"), put("Fix", "  \n "), put("Fix", "the cart", 12)]).toEqual([
    "blocked",
    "blocked",
    "blocked",
  ]);
});

// witness: apps/web/src/zerops/composerTask.ts |         task.source.conversationId === here.conversationId && →         true &&
it("CS49: Each task put from a conversation as written keeps a trace card there, oldest first, and a task a board ask of it put, its plan's too, or one put from another conversation, keeps none; breaks: a put task vanishes from its conversation, stands twice beside its ask's card, or shows in a conversation it was not put from", () => {
  const asked = boardAskPlaces(
    [
      ["ask-1", "turn-1", "2026-12-09T10:00:00.000Z", "t-asked", "t-asked"].join("\t"),
      ["ask-2", "turn-2", "2026-12-09T10:05:00.000Z", "", "t-plan-1,t-plan-2"].join("\t"),
    ].join("\n"),
  ).flatMap((ask) => ask.put);
  const tasks = [
    task("t-late", "2026-12-09T11:00:00Z", fromHere),
    task("t-early", "2026-12-09T09:00:00Z", fromHere),
    task("t-asked", "2026-12-09T10:01:00Z", fromHere),
    task("t-plan-2", "2026-12-09T10:06:00Z", fromHere),
    task("t-there", "2026-12-09T10:30:00Z", { ...fromHere, conversationId: "c-other" }),
    task("t-wren", "2026-12-09T10:40:00Z", { ...fromHere, mateProjectId: "p-wren" }),
    task("t-board", "2026-12-09T10:50:00Z", { kind: "board", putBy: "u-mara", title: "New" }),
  ];
  expect(boardPutsHere(tasks, FROM, new Set(asked)).map((put) => put.taskId)).toEqual([
    "t-early",
    "t-late",
  ]);
});

const at = (time: string) => `2026-12-09T${time}:00.000Z`;
const turnId = TurnId.make("turn-ask");
const said = (id: string, time: string, role: "user" | "assistant"): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role,
    text: `${role} ${id}`,
    turnId: role === "user" ? null : turnId,
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
  },
});

// witness: apps/web/src/components/chat/timelineRows/attached.logic.ts | (other, index) => index > item && opens(other) → (other, index) => index > -1 && opens(other)
it("CS50: A task put as written stands in its conversation where it was put, after the talk before it and before the message sent after it; breaks: its trace card jumps to the conversation's bottom or above the words that led to it", () => {
  const timelineEntries = [
    said("ask", "10:00", "user"),
    said("answer", "10:01", "assistant"),
    said("next", "10:20", "user"),
  ];
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries),
    timelineEntries,
    isWorking: false,
    activeTurnStartedAt: null,
    boardPuts: [{ taskId: "t-put", createdAt: at("10:10"), itemId: "answer" }],
  });
  const order = rows.flatMap((row) =>
    row.kind === "board-put" ? ["put"] : row.kind === "message" ? [row.message.id] : [],
  );
  expect(order).toEqual(["ask", "answer", "put", "next"]);
});

// witness: apps/web/src/components/chat/timelineRows/attached.logic.ts |   if (row.id === itemId || (row.kind === "message" && row.message.id === itemId)) return true; →   if (false) return true;
it("CS-PUT-AT-ITEM: A task put as written stands after the item it was put at, whatever HQ's clock stamped on it, one whose put named no item at the conversation's end, and one whose item is in the turns not loaded yet not among those loaded; breaks: a put HQ stamped a minute behind the Mate stands above the words that led to it, or an older Mate's put stands before a message sent after it", () => {
  const timelineEntries = [
    said("ask", "10:00", "user"),
    said("answer", "10:01", "assistant"),
    said("next", "10:20", "user"),
  ];
  const order = (earlierFrom: string | null, boardPuts: ReadonlyArray<BoardPutHere>) =>
    deriveMessagesTimelineRows({
      runCards: turnRunCards(timelineEntries),
      timelineEntries,
      isWorking: false,
      activeTurnStartedAt: null,
      earlierFrom,
      boardPuts,
    }).flatMap((row) =>
      row.kind === "board-put" ? [row.taskId] : row.kind === "message" ? [row.message.id] : [],
    );
  // HQ stamped t-behind before Mara asked; she put it after Moss answered. An older Mate's put
  // names no item.
  const puts = [
    { taskId: "t-behind", createdAt: at("09:59"), itemId: "answer" },
    { taskId: "t-older", createdAt: at("10:05"), itemId: null },
  ];
  expect(order(null, puts)).toEqual(["ask", "answer", "t-behind", "next", "t-older"]);
  expect(
    order(at("10:00"), [{ taskId: "t-earlier", createdAt: at("09:00"), itemId: "before" }]),
  ).toEqual(["ask", "answer", "next"]);
  // HQ's clock ahead of the Mate's: a put at a note of a run not loaded yet, stamped after the
  // loaded turns began, still stands with its run.
  expect(
    order(at("10:00"), [{ taskId: "t-ahead", createdAt: at("10:30"), itemId: "c1/r/9/i/2" }]),
  ).toEqual(["ask", "answer", "next"]);
});

// witness: apps/web/src/components/chat/timelineRows/attached.logic.ts |     const above = head < 0 && item < 0 && !allLoaded && (itemId !== null || live !== true); →     const above = head < 0 && item < 0 && !allLoaded && itemId !== null;
it("CS-PUT-UNPLACED: A task put from a conversation that names no item, a board ask's put whose ask is in the turns not loaded yet among them, is not drawn among the loaded turns, and once every turn is loaded its ask's card stands for it; breaks: after a reload a task the Mate proposed hours ago stands under the latest answer as if just put, and every later message lands above it", () => {
  const timelineEntries = [
    said("ask", "10:00", "user"),
    said("answer", "10:01", "assistant"),
    said("next", "10:20", "user"),
  ];
  // Moss proposed t-proposed at 09:00, in a turn the page has not loaded: its ask is not held, and
  // HQ's Board gives the put back naming no item.
  const tasks = [task("t-proposed", at("09:01"), fromHere)];
  const order = (earlierFrom: string | null, asked: ReadonlyArray<string>) =>
    deriveMessagesTimelineRows({
      runCards: turnRunCards(timelineEntries),
      timelineEntries,
      isWorking: false,
      activeTurnStartedAt: null,
      earlierFrom,
      boardPuts: boardPutsHere(tasks, FROM, new Set(asked)),
    }).flatMap((row) =>
      row.kind === "board-put" ? [row.taskId] : row.kind === "message" ? [row.message.id] : [],
    );
  expect(order(at("10:00"), [])).toEqual(["ask", "answer", "next"]);
  // Every turn loaded: its ask's card is held and follows the task, so no trace stands for it.
  expect(order(null, ["t-proposed"])).toEqual(["ask", "answer", "next"]);
});

// witness: apps/web/src/zerops/composerTask.ts |   return last === undefined ? {} : { itemId: last }; →   return {};
it("CS-PUT-NAMES-ITEM: A task put as written from a conversation names the conversation's last message, never a thought drawn after it, and HQ's Board gives it back with the put; breaks: its trace card has no item to stand after and falls to the conversation's end", () => {
  const from = { ...FROM, ...putAtItem([{ id: "m-ask" }, { id: "m-answer" }]) };
  expect(
    manualTaskPut({ title: "Fix", brief: "the cart", over: 0, from, choice: ANY_MATE_NORMAL }),
  ).toEqual({
    kind: "ready",
    request: { title: "Fix", brief: "the cart", from: { ...FROM, itemId: "m-answer" } },
  });
  expect(putAtItem([])).toEqual({});
  // The Mate's thought after its answer stands inside the answer's turn: no row to stand after.
  expect(
    putAtItem([
      { id: "m-answer", role: "assistant" },
      { id: "m-thought", role: "reasoning" },
    ]),
  ).toEqual({ itemId: "m-answer" });
  const put = task("t-put", at("10:10"), { ...fromHere, itemId: "m-answer" });
  expect(boardPutsHere([put], FROM, new Set())).toEqual([
    { taskId: "t-put", createdAt: at("10:10"), itemId: "m-answer" },
  ]);
});
