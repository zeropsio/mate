import { MessageId, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import {
  endArrivals,
  historicalInsertions,
  earlierTurnsRead,
  earlierTurnsReached,
  messagesMovedUnderCard,
} from "./timelineRows/reading.logic";
import { idleSeamDrops } from "./timelineRows/folds.logic";
import { rowGap } from "./timelineRows/gaps.logic";
import type { MessagesTimelineRow } from "./timelineRows/row";
import { turnRunCards } from "./__fixtures__/runCards";
import { deliveryWords } from "./deliveryWords.logic";
import { growsAsArrival } from "./useTimelineGrowth";
import { openingWay, takenOfOpening } from "./useOpensInPlace";
import { createEndFollow, endReach } from "./timelineEndFollow";

const at = (time: string) => `2026-03-02T${time}:00.000Z`;

/** The person's message, or the Mate's answer in its turn. */
const message = (id: string, time: string, turn?: string): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role: turn === undefined ? "user" : "assistant",
    text:
      turn === undefined ? "Add the opening hours to the footer." : "Done: the footer shows them.",
    turnId: turn === undefined ? null : TurnId.make(turn),
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
  },
});

/** The conversation's row ids, with the branch-changed notice standing at its end. */
const order = (timelineEntries: ReadonlyArray<TimelineEntry>) =>
  deriveMessagesTimelineRows({
    runCards: {},
    isWorking: false,
    activeTurnStartedAt: null,
    timelineEntries,
    notices: ["branch-changed"],
  }).map((row) => row.id);

// witness: apps/web/src/components/chat/timelineRows/reading.logic.ts |   const tail = previous.findLast(ownRow); →   const tail = previous.at(-1);
it("CS12: A message sent while a notice stands at the conversation's end arrives at the end, above the notice, and never joins as history; breaks: the sent message is placed in one frame and the column jumps instead of gliding", () => {
  const before = order([message("asks", "10:00"), message("answer", "10:05", "turn-1")]);
  const after = order([
    message("asks", "10:00"),
    message("answer", "10:05", "turn-1"),
    message("sent", "10:20"),
  ]);
  expect({
    history: [...historicalInsertions(before, after)],
    arrivals: [...endArrivals(before, after)],
  }).toEqual({ history: [], arrivals: ["sent"] });
});

// witness: apps/web/src/components/chat/timelineRows/folds.logic.ts |     if (next === undefined || next.kind === "notice" || idle(next)) drops.push(index); →     if (idle(next)) drops.push(index);
it("CS14: A line of time, a day's or a pause's, stands only before a row it dates: one whose entry drew no row, left last or with only the end's notices after it, is not drawn; breaks: a conversation ends in a date line with nothing under it", () => {
  const day = (id: string): MessagesTimelineRow => ({
    kind: "seam",
    id: `seam:day:${id}`,
    createdAt: at("09:00"),
    seam: "day",
  });
  const waits: MessagesTimelineRow = {
    kind: "mate-wait",
    id: "mate-wait",
    createdAt: at("09:01"),
    awaited: [],
  };
  const notice: MessagesTimelineRow = {
    kind: "notice",
    id: "notice:branch-changed",
    createdAt: at("09:02"),
    noticeId: "branch-changed",
  };
  expect(idleSeamDrops([day("a"), waits, day("b")])).toEqual([2]);
  expect(idleSeamDrops([day("a"), waits, day("b"), notice])).toEqual([2]);
  expect(idleSeamDrops([day("a"), day("b"), waits])).toEqual([0]);
  expect(idleSeamDrops([day("a"), waits])).toEqual([]);
});

// witness: apps/web/src/components/chat/timelineRows/reading.logic.ts |   return new Set(rows.slice(read).flatMap((row) => (row.kind === "seam" ? [] : [row.id]))); →   return new Set(rows.flatMap((row) => (row.kind === "seam" ? [] : [row.id])));
it("CS15: When earlier turns land above the conversation, every row of the turns read may hold the reader's place, which begin at their first message, so the list keeps the first of them in its own view: never a line of time, nor a row kept from earlier turns above them, which joins its turn far above; breaks: the reader is thrown thousands of pixels, following a kept approval or a day line to where it now stands, or nothing holds the place because the one row held was cut off at the top of the view", () => {
  const row = (id: string, kind = "message") => ({ id, kind });
  const kept = row("approval-kept", "record");
  const read = [row("read-first"), row("read-second")];
  expect([
    ...earlierTurnsRead([row("seam:day:a", "seam"), kept, row("seam:day:b", "seam"), ...read]),
  ]).toEqual(["read-first", "read-second"]);
  expect([
    ...earlierTurnsRead([
      row("seam:day:a", "seam"),
      kept,
      row("seam:earlier", "seam"),
      row("seam:day:b", "seam"),
      read[0]!,
      row("seam:day:c", "seam"),
      read[1]!,
    ]),
  ]).toEqual(["read-first", "read-second"]);
  expect([...earlierTurnsRead([row("seam:day:a", "seam"), kept])]).toEqual(["approval-kept"]);
});

// witness: apps/web/src/components/chat/conversation.logic.ts |   if (message.queued === true) return "queued"; →   if (message.queued !== true) return "queued";
it("CS-QUEUEDWAITS: A message sent while the Mate works and held in the queue for its own run says it waits however much of the working turn comes after it, and is read once its run took it; breaks: on an agent that takes messages only after its turn, the next step of the work it waits behind marks it read", () => {
  const turn = TurnId.make("turn-1");
  const sent = (id: string, time: string, queued: boolean): TimelineEntry => {
    const entry = message(id, time);
    return entry.kind !== "message"
      ? entry
      : {
          ...entry,
          message: { ...entry.message, turnId: turn, ...(queued ? { queued: true as const } : {}) },
        };
  };
  const step = (id: string, time: string): TimelineEntry => ({
    id,
    kind: "work",
    createdAt: at(time),
    entry: { id, createdAt: at(time), label: "Ran the build", tone: "tool", turnId: turn },
  });
  const receiptOf = (waiting: boolean) => {
    const timelineEntries = [
      sent("asks", "10:00", false),
      step("build", "10:01"),
      sent("also", "10:02", waiting),
      step("test", "10:03"),
    ];
    return deriveMessagesTimelineRows({
      runCards: turnRunCards(timelineEntries, true),
      isWorking: true,
      activeTurnStartedAt: at("10:00"),
      runningTurnId: turn,
      timelineEntries,
    }).flatMap((row) => (row.kind === "message" && row.id === "also" ? [row.receipt] : []));
  };
  expect(receiptOf(true)).toEqual(["queued"]);
  // Sent into the run, it is its card's bubble (R2): no line of the conversation.
  expect(receiptOf(false)).toEqual([]);
});

// witness: apps/web/src/components/chat/timelineRows/reading.logic.ts |     if (now !== undefined && cardNow !== undefined && cardNow < now) moved.add(row.id); →     if (now !== undefined && cardNow !== undefined && cardNow > now) moved.add(row.id);
it("CS-QUEUED-GLIDE: A message that waited in the queue above the working card and stands under that card once its run ends is told as moved, so it glides there; one still waiting above the card, and the person's message that opened the card, stay put; breaks: the waiting message jumps hundreds of pixels in one frame, or a message that never moved glides", () => {
  const person = (id: string, queued: boolean) =>
    ({ kind: "message", id, message: { queued } }) as const;
  const card = (id: string) => ({ kind: "card", id }) as const;
  const answer = (id: string) => ({ kind: "message", id, message: {} }) as const;
  const waiting = [person("asks", false), person("next", true), card("card-1")];
  expect({
    waiting: [...messagesMovedUnderCard(waiting, waiting)],
    steered: [
      ...messagesMovedUnderCard(waiting, [
        person("asks", false),
        person("next", true),
        card("card-1"),
        answer("done"),
      ]),
    ],
    ended: [
      ...messagesMovedUnderCard(waiting, [
        person("asks", false),
        card("card-1"),
        answer("done"),
        person("next", true),
        card("card-2"),
      ]),
    ],
  }).toEqual({ waiting: [], steered: [], ended: ["next"] });
});

// witness: apps/web/src/components/chat/timelineEndFollow.ts |   return arrived || gap >= GLIDE_FROM_PX ? "glide" : "at-once"; →   return gap >= GLIDE_FROM_PX ? "glide" : "at-once";
it("CS-ARRIVAL-GLIDES: A row new at the conversation's end since the view last stood there is reached by a glide however short its way, while the row the view stood with, growing a few pixels, is taken at once and a long way glides; breaks: the next run's card arriving under its answer steps the view tens of pixels in one frame", () => {
  expect([
    endReach({ gap: 37, tail: "card:next", stoodWith: "answer" }),
    endReach({ gap: 12, tail: "answer", stoodWith: "answer" }),
    endReach({ gap: 120, tail: "answer", stoodWith: "answer" }),
  ]).toEqual(["glide", "at-once", "glide"]);
});

// witness: apps/web/src/components/chat/timelineEndFollow.ts |       owed += Math.max(0, grew) + grewAbove(); →       owed += Math.max(0, grew);
it("CS-GREWABOVE: Rows not yet drawn above the view taking a new estimate move the end with no row to tell it, and the view stands at the end in that same frame; what grows in the view glides; breaks: opening a conversation throws its words 269 px down and glides them back", () => {
  let frames = 0;
  const browser = {
    window: { matchMedia: () => ({ matches: false }) },
    requestAnimationFrame: () => ++frames,
    cancelAnimationFrame: () => undefined,
  };
  Object.assign(globalThis, browser);
  try {
    const tops = new Map([
      ["old", 0],
      ["read", 2000],
      ["last", 2500],
    ]);
    const element = { scrollTop: 2200, scrollHeight: 3000, clientHeight: 800 };
    const follow = createEndFollow({
      viewport: () => element as HTMLElement,
      follows: () => true,
      tail: () => "last",
      rows: {
        at: (top) => [...tops].findLast(([, rowTop]) => rowTop <= top)?.[0],
        topOf: (id) => tops.get(id),
      },
      placeEnd: () => undefined,
    });
    follow.follow();
    tops.set("read", 2269).set("last", 2769);
    element.scrollHeight += 269;
    follow.follow();
    expect({ top: element.scrollTop, frames }).toEqual({ top: 2469, frames: 0 });

    tops.set("last", 2900);
    element.scrollHeight += 131;
    follow.follow();
    expect({ top: element.scrollTop, frames }).toEqual({ top: 2469, frames: 1 });
  } finally {
    for (const name of Object.keys(browser)) Reflect.deleteProperty(globalThis, name);
  }
});

// witness: apps/web/src/components/chat/useOpensInPlace.ts |   return Math.max(0, at.pressedTop - (at.viewTop + at.fade + at.pressedHeight)); →   return Math.max(0, at.pressedTop - at.viewTop);
it("CS-OPENWAY: An open pressed in the last row of a conversation followed to its end is taken up only until the pressed line stands under the top fade with a line's breath over it, decided as it is pressed; the rest grows down; at 1440 the crew card's Done of 484 px is taken whole; breaks: on a phone the line just pressed is thrown off the top of the view", () => {
  const phone = openingWay({ pressedTop: 665, pressedHeight: 16, viewTop: 52, fade: 40 });
  const wide = openingWay({ pressedTop: 613, pressedHeight: 16, viewTop: 65, fade: 48 });
  // The view goes up by what the end carries; from where it stood as pressed, never past its way.
  const steps = (way: number, grown: ReadonlyArray<number>) => {
    let top = 1000;
    const opened = { until: top + way };
    return grown.map((grew) => {
      const step = takenOfOpening(opened, grew, top);
      top += step.carried;
      return step;
    });
  };
  expect({ phone, wide }).toEqual({ phone: 557, wide: 484 });
  expect(steps(wide, [164, 128, 84, 49, 28, 15, 9, 4, 3])).toEqual(
    [164, 128, 84, 49, 28, 15, 9, 4, 3].map((carried) => ({ carried, down: 0 })),
  );
  expect(steps(phone, [300, 200, 150])).toEqual([
    { carried: 300, down: 0 },
    { carried: 200, down: 0 },
    { carried: 57, down: 93 },
  ]);
});

// witness: apps/web/src/components/chat/useTimelineGrowth.ts |   if (row.steps) return false; →   if (row.steps && row.measured) return false;
it("CS-STEPCARRIED: A row stepping its own height by hand at the end grows in place, carried in the frame it grows, even on its first measurement since it came and while the end glides; one that came at the end and was never measured glides as its arrival; breaks: a fold opened in the crew's card at the end glides after its first step, the card's foot under the composer for six frames", () => {
  const row = { measured: false, arrived: true, arriving: true, gliding: true };
  expect([
    growsAsArrival({ ...row, steps: true }),
    growsAsArrival({ ...row, steps: false }),
    growsAsArrival({ ...row, steps: false, measured: true, arriving: false }),
  ]).toEqual([false, true, false]);
});

/** A conversation followed at its end, in a browser, which holds a scroll within the end. */
const followedAtItsEnd = () => {
  let top = 2400;
  const element = {
    scrollHeight: 3000,
    clientHeight: 600,
    get scrollTop() {
      return Math.min(top, element.scrollHeight - element.clientHeight);
    },
    set scrollTop(next: number) {
      top = Math.min(next, element.scrollHeight - element.clientHeight);
    },
  };
  const follow = createEndFollow({
    viewport: () => element as HTMLElement,
    follows: () => true,
    tail: () => "reply",
    placeEnd: () => undefined,
  });
  follow.observe();
  return { element, follow };
};

// witness: apps/web/src/components/chat/timelineEndFollow.ts |         const top = Math.max(0, shrinking.from + shrinking.by); →         const top = Math.max(0, at + grew);
it("CS-SHRINKTOGETHER: Two rows above the view that shrink in one frame take it up by both together, and it stands at the end the list already holds; breaks: two pictures settling at once throw the reply down by the second's shrink and it glides back", () => {
  const { element, follow } = followedAtItsEnd();
  // The list takes both rows' heights before the second is told.
  element.scrollHeight = 2893;
  follow.follow(-53.5);
  follow.observe();
  follow.follow(-53.5);
  expect(element.scrollTop).toBe(2293);
});

// witness: apps/web/src/components/chat/timelineEndFollow.ts |           shrinking = { from: at + pulled, by: 0 }; →           shrinking = { from: at, by: 0 };
it("CS-SHRINKTAKEN: A row above the view that shrinks, whose shorter end the browser has already pulled the view to before the shrink is told, takes the view up once: it stands at the end; breaks: a conversation opened for the first time shows 54 px short of its end and glides there", () => {
  const { element, follow } = followedAtItsEnd();
  element.scrollHeight = 2946;
  follow.observe();
  follow.follow(-54);
  expect(element.scrollTop).toBe(2346);
});

// witness: apps/web/src/components/chat/timelineEndFollow.ts |     return kept === null ? end : Math.min(end, element.scrollTop); →     return end;
it("CS-OWN-WAY: A person scrolling slowly back to the conversation's end moves it alone once following turns on just short of the end; breaks: as the way back to the end goes away, the conversation jumps up to 40 px under their finger", () => {
  const { element, follow } = followedAtItsEnd();
  element.scrollTop = 2363;
  follow.keep();
  follow.follow();
  const turnedOn = element.scrollTop;
  element.scrollTop = 2380;
  follow.follow();
  expect([turnedOn, element.scrollTop]).toEqual([2363, 2380]);
});

// witness: apps/web/src/components/chat/timelineEndFollow.ts |         (!wayLeft && endReach({ gap, tail: tail(), stoodWith }) === "at-once") || →         endReach({ gap, tail: tail(), stoodWith }) === "at-once" ||
it("CS-OWN-WAY-GLIDES: When the end grows while a person stands just short of it, the growth is carried and the rest of the way glides; breaks: the first streamed line jumps the conversation by what they had left", () => {
  let frames = 0;
  const browser = {
    window: { matchMedia: () => ({ matches: false }) },
    requestAnimationFrame: () => ++frames,
    cancelAnimationFrame: () => undefined,
  };
  Object.assign(globalThis, browser);
  try {
    const { element, follow } = followedAtItsEnd();
    follow.follow();
    element.scrollTop = 2370;
    follow.keep();
    element.scrollHeight = 3008;
    follow.follow(8);
    expect({ top: element.scrollTop, gliding: follow.gliding() }).toEqual({
      top: 2378,
      gliding: true,
    });
  } finally {
    for (const name of Object.keys(browser)) Reflect.deleteProperty(globalThis, name);
  }
});

// witness: apps/web/src/components/chat/timelineRows/personRows.logic.ts |         entry.message.stoppedUnread !== undefined →         entry.message.stoppedUnread === undefined
it("CS-STOPPED-UNREAD: A message the person steered into a turn and stopped before the Mate read it stands under the stopped card as not read because they stopped the Mate, with why and what they can do; a message read stays plain; breaks: it reads as a message the Mate reads at its next step, though nothing runs after a Stop", () => {
  const turn = TurnId.make("thread-ada/r/1");
  const step: TimelineEntry = {
    id: "build",
    kind: "work",
    createdAt: at("10:01"),
    entry: {
      id: "build",
      createdAt: at("10:01"),
      label: "Ran the build",
      tone: "tool",
      turnId: turn,
    },
  };
  const asked = message("asks", "10:00");
  const steered = (stopped: boolean): TimelineEntry => {
    const entry = message("docs", "10:05");
    return entry.kind !== "message"
      ? entry
      : {
          ...entry,
          message: {
            ...entry.message,
            ...(stopped
              ? {
                  stoppedUnread: {
                    runId: "thread-ada/r/1",
                    itemId: "thread-ada/r/1/i/2",
                    waits: true,
                  },
                }
              : {}),
          },
        };
  };
  const receiptOf = (stopped: boolean) => {
    const timelineEntries = [
      {
        ...asked,
        message: { ...(asked as { message: object }).message, turnId: turn },
      } as TimelineEntry,
      step,
      steered(stopped),
    ];
    return deriveMessagesTimelineRows({
      runCards: turnRunCards(timelineEntries, false),
      isWorking: false,
      activeTurnStartedAt: null,
      runningTurnId: null,
      timelineEntries,
    }).flatMap((row) => (row.kind === "message" && row.id === "docs" ? [row.receipt] : []));
  };
  expect(receiptOf(true)).toEqual(["stopped"]);
  expect(receiptOf(false)).not.toEqual(["stopped"]);
  const said = (mine: boolean, waits: boolean) =>
    deliveryWords({ kind: "stopped", mine, waits }, "Rhea", (time) => time);
  const words = said(true, true);
  expect(words.line).toBe("Not read: you stopped Rhea");
  expect(words.why).toMatch(/never got it/u);
  expect(words.why).toMatch(/Send it again, or take it back/u);
  // Sent again it goes with what the Mate should know now: the words say so.
  expect(words.why).toMatch(/new message with what Rhea should know now/u);
  expect(said(true, false).why).not.toMatch(/Send it again/u);
  // A read-along viewer did not stop it and may do nothing with it.
  expect(said(false, true).line).toBe("Not read: Rhea was stopped");
  expect(said(false, true).why).not.toMatch(/You |Send it again/u);
  for (const each of [words, said(true, false), said(false, true)])
    expect(`${each.line} ${each.why}`).not.toMatch(/reads it|next step|may not have/iu);
});

// witness: apps/web/src/components/chat/conversation.logic.ts | (entry.message.stoppedUnread === undefined ? ownerOf(index) : undefined) → ownerOf(index)
it("CS-STOPPED-UNREAD-OLDERWORK: A message a Stop left unread stands by itself as not read though a command an older turn left running ended after it; breaks: it stands inside the older answer as sent during that work, with no Send again and no Take it back", () => {
  const turn = (n: number) => TurnId.make(`thread-ada/r/${n}`);
  const ran = (id: string, time: string, n: number): TimelineEntry => ({
    id,
    kind: "work",
    createdAt: at(time),
    entry: { id, createdAt: at(time), label: "Ran the build", tone: "tool", turnId: turn(n) },
  });
  const asked = (id: string, time: string, over: object): TimelineEntry => {
    const entry = message(id, time);
    return { ...entry, message: { ...(entry as { message: object }).message, ...over } } as never;
  };
  const timelineEntries = [
    asked("first", "10:00", { turnId: turn(1) }),
    ran("build", "10:01", 1),
    asked("second", "10:02", { turnId: turn(2) }),
    ran("essay", "10:03", 2),
    asked("docs", "10:04", {
      turnId: null,
      stoppedUnread: { runId: turn(2), itemId: "thread-ada/r/2/i/4", waits: true },
    }),
    ran("build-ended", "10:05", 1),
  ];
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries, false),
    isWorking: false,
    activeTurnStartedAt: null,
    runningTurnId: null,
    timelineEntries,
  });
  expect(
    rows.flatMap((row) => (row.kind === "message" && row.id === "docs" ? [row.receipt] : [])),
  ).toEqual(["stopped"]);
});

// witness: apps/web/src/components/chat/timelineRows/reading.logic.ts |   if (!input.moved || input.loading || !input.towardTop || input.line === null) return false; →   if (input.loading || !input.towardTop || input.line === null) return false;
it("CS-EARLIERREACHED: Scrolling up toward the line of earlier turns loads them by itself once it is within a screen above the view, once per move of the person's, never while a page is on its way and never on a scroll down; breaks: a page that lands leaving the line in sight asks for the next one by itself, and the conversation loads its whole history in a loop", () => {
  const view = { top: 100, bottom: 900 };
  const near = { top: -500, bottom: -460 };
  const reached = (over: Partial<Parameters<typeof earlierTurnsReached>[0]>) =>
    earlierTurnsReached({
      moved: true,
      loading: false,
      towardTop: true,
      line: near,
      view,
      ...over,
    });
  expect(reached({})).toBe(true);
  expect(reached({ line: { top: 300, bottom: 340 } })).toBe(true);
  expect(reached({ line: { top: -1200, bottom: -1160 } })).toBe(false);
  expect(reached({ line: null })).toBe(false);
  expect(reached({ towardTop: false })).toBe(false);
  expect(reached({ loading: true })).toBe(false);
  // The page landed and the list kept the row read: no move of the person's, no next page.
  expect(reached({ moved: false })).toBe(false);
});

// witness: apps/web/src/components/chat/timelineRows/gaps.logic.ts | return endsInCopyLine(previous) ? "run-after-words" : "run"; → return isMateProse(previous) ? "run-after-words" : "run";
it("CS-CARDROOM: What follows an answer that left a change's card keeps a whole turn's room from that card, and a copy line's room less only under words that end in one; breaks: on a phone the Mate's next message sticks to the change card over it", () => {
  const answer = (cards: ReadonlyArray<{ readonly number: number }>) =>
    ({ kind: "message", message: { role: "assistant" }, report: { cards } }) as never;
  const next = {
    run: { kind: "work-line" },
    person: { kind: "message", message: { role: "user" } },
    chapter: { kind: "task-ask" },
  };
  const under = (cards: ReadonlyArray<{ readonly number: number }>) =>
    Object.values(next).map((row) => rowGap(answer(cards), row as never));
  expect({ card: under([{ number: 9 }]), words: under([]) }).toEqual({
    card: ["run", "turn", "chapter"],
    words: ["run-after-words", "turn-after-words", "chapter-words"],
  });
});
