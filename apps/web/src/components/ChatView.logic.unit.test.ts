import { EngineOperationFailed } from "@t3tools/client-runtime/data/fixtures";
import {
  MessageId,
  ThreadId,
  OrchestrationDispatchCommandError,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { EngineWordsBack } from "@t3tools/client-runtime/data/projections/mate";

import {
  createLocalDispatchSnapshot,
  deriveComposerSendState,
  getAntigravitySendBlockReason,
  hasServerAcknowledgedLocalDispatch,
  queuedSendOutcome,
  queuedSendStays,
  resolveDraftHeroState,
  shouldRefocusComposerOnWindowFocus,
  takenUpSince,
  mateKeepsSends,
  sendAgainBy,
  wordsBackHere,
  wordsBackOffer,
} from "./ChatView.logic";
import { draftWordsBack } from "../composerWordsBack";
import type { Thread } from "../types";

const wordsOf = (items: ReadonlyArray<EngineWordsBack>) =>
  draftWordsBack(items, { pictures: 0, files: 0 }).words;

/** A send the engine refused with its code, as a queued send's failure carries it. */
const refused = (code: string, message: string) => ({
  kind: "error" as const,
  error: new OrchestrationDispatchCommandError({
    message,
    cause: new EngineOperationFailed({ outcome: "refused", message, code }),
  }),
});

// witness: apps/web/src/zerops/sendRefusal.ts |   return code !== null && TOO_LATE.has(code); →   return false;
it("RPB-STALEPRESS: A queued Try again or Continue the engine refuses as too late (a run already went on with the run that broke off, or newer work came after it) is dropped with the engine's words, while any other refusal is held for the person to retry; breaks: a stale Continue sits in the queue as Didn't send, and each retry is refused again", () => {
  expect(queuedSendOutcome(refused("run-continued", "It already went on."), 0)).toEqual({
    action: "drop",
    reason: "It already went on.",
  });
  expect(queuedSendOutcome(refused("nothing-to-continue", "Newer work came after it."), 0)).toEqual(
    { action: "drop", reason: "Newer work came after it." },
  );
  expect(queuedSendOutcome(refused("run-ended", "That turn is over."), 0)).toEqual({
    action: "hold",
    reason: "That turn is over.",
  });
});

// witness: apps/web/src/components/ChatView.logic.ts | sendUnanswered(error) || → false ||
it("RPB-NO-ANSWER: A send whose answer never came goes again by itself, then stands unanswered with Retry, and is never taken for one the Mate refused; breaks: a message sent as the connection broke is back in the composer though the Mate has it, and the next press lands it twice", () => {
  const cut = {
    kind: "error" as const,
    error: new OrchestrationDispatchCommandError({
      message: "The Mate did not answer.",
      cause: new EngineOperationFailed({ outcome: "unresolved", message: "No answer." }),
    }),
  };
  expect(queuedSendOutcome(cut, 0)).toEqual({ action: "requeue" });
  expect(queuedSendOutcome(cut, 99)).toMatchObject({ action: "hold", unanswered: true });
});

// witness: apps/web/src/components/ChatView.logic.ts |         if (!once) →         if (false)
it("RPB-SENDS-ITSELF: A message no Mate answered says it sends itself and names when it goes again; one of a crew, which could land twice, waits for Retry; breaks: the line asks for a Retry while the message goes by itself, or a crew's lead reads it twice", () => {
  const cut = {
    kind: "error" as const,
    error: new OrchestrationDispatchCommandError({
      message: "The Mate did not answer.",
      cause: new EngineOperationFailed({ outcome: "unresolved", message: "No answer." }),
    }),
  };
  expect(queuedSendOutcome(cut, 99)).toEqual({
    action: "hold",
    unanswered: true,
    againInMs: 15_000,
    reason: "Couldn't reach it. Keep the app open and it sends itself.",
  });
  expect(queuedSendOutcome(cut, 0, false)).toEqual({
    action: "hold",
    unanswered: true,
    reason: "Couldn't reach it. Retry when it's back.",
  });
});

// witness: apps/web/src/components/ChatView.logic.ts | (outcome.action === "hold" && outcome.againInMs !== undefined) → false
it("RPB-ASKER-WAITS: Whoever asked for a send hears that it stays only where it stays: one that goes again by itself is told once it went; breaks: a call says an order did not go, and the Mate gets it a moment later", () => {
  const cut = { kind: "interrupted" as const };
  expect(
    [
      queuedSendOutcome(cut, 0),
      queuedSendOutcome(cut, 99),
      queuedSendOutcome(cut, 0, false),
      queuedSendOutcome({ kind: "upload-failed" }, 0),
    ].map(queuedSendStays),
  ).toEqual([
    null,
    null,
    "Couldn't reach it. Retry when it's back.",
    "An attachment didn't upload.",
  ]);
});

// witness: apps/web/src/components/ChatView.logic.ts | aim: newest.about ?? null }; → ...(newest.about === undefined ? {} : { aim: newest.about }) };
it("RPB-STOP-ORDER: Two messages a Stop took back return to the composer oldest first, after what the person typed, aimed where the newest one was aimed, at no Draft when it was aimed at none; a refused send goes back only into an empty composer; breaks: a Stop over a message aimed at Draft #7 and a newer one aimed at none leaves the composer aimed at #7", () => {
  const about = { kind: "change" as const, appId: "app-1", number: 7 };
  const plain = { messageId: "m1", text: "Fix the footer", withdrawn: true, attachments: [] };
  const aimed = {
    messageId: "m2",
    text: "Also the header",
    withdrawn: true,
    about,
    attachments: [],
  };
  const here = (back: ReadonlyArray<EngineWordsBack>, composerHolds = false) =>
    wordsBackHere({
      composerHolds,
      composerAimed: false,
      back,
      takenBackHere: new Set(back.map((message) => message.messageId)),
      sentHere: new Set(),
    });
  const both = here([plain, aimed]);
  expect(both?.aim).toEqual(about);
  expect(both?.withdrawn).toBe(true);
  expect(wordsOf(both?.items ?? [])).toBe("Fix the footer\n\nAlso the header");
  // The inverse order: the newest taken back was aimed at no Draft, so the composer is aimed at none.
  expect(here([aimed, plain])?.aim).toBeNull();
  // Taken once: the same answer read again changes nothing.
  const takenBackHere = new Set(["m1"]);
  wordsBackHere({
    composerHolds: false,
    composerAimed: false,
    back: [plain],
    takenBackHere,
    sentHere: new Set(),
  });
  expect(
    wordsBackHere({
      composerHolds: false,
      composerAimed: false,
      back: [plain],
      takenBackHere,
      sentHere: new Set(),
    }),
  ).toBeNull();
  const refused = [{ messageId: "m3", text: "Start work", withdrawn: false, attachments: [] }];
  expect(
    wordsBackHere({
      composerHolds: true,
      composerAimed: false,
      back: refused,
      takenBackHere: new Set(),
      sentHere: new Set(["m3"]),
    }),
  ).toBeNull();
  const refusedHere = wordsBackHere({
    composerHolds: false,
    composerAimed: false,
    back: refused,
    takenBackHere: new Set(),
    sentHere: new Set(["m3"]),
  });
  expect(refusedHere?.withdrawn).toBe(false);
  expect(refusedHere?.aim).toBeUndefined();
  expect(wordsOf(refusedHere?.items ?? [])).toBe("Start work");
});

// witness: apps/web/src/components/ChatView.logic.ts |   if (input.composerHolds) return null; →   if (input.composerHolds) input.sentHere.delete(input.back[0]?.messageId ?? "");
it("RPB-REFUSED-BATCH: Two messages admission refused together both come back, oldest first, into an empty composer, and while the composer holds other words they wait and come back once it is empty; breaks: the second message, or both, are gone from the conversation and from the composer", () => {
  const back = ["Fix the footer", "Also the header"].map((text, index) => ({
    messageId: `m${index + 1}`,
    text,
    withdrawn: false,
    attachments: [],
  }));
  const sentHere = new Set(["m1", "m2"]);
  const here = (composerHolds: boolean) =>
    wordsBackHere({
      composerHolds,
      composerAimed: false,
      back,
      takenBackHere: new Set(),
      sentHere,
    });
  expect(here(true)).toBeNull();
  const both = here(false);
  expect(wordsOf(both?.items ?? [])).toBe("Fix the footer\n\nAlso the header");
  expect(both?.aim).toBeUndefined();
  expect(here(false)).toBeNull();
  // A Stop's words fill the composer: the refused ones wait behind them.
  const stopped = { messageId: "m3", text: "Stop this", withdrawn: true, attachments: [] };
  const waiting = new Set(["m1"]);
  const mixed = wordsBackHere({
    composerHolds: false,
    composerAimed: false,
    back: [...back, stopped],
    takenBackHere: new Set(["m3"]),
    sentHere: waiting,
  });
  expect(wordsOf(mixed?.items ?? [])).toBe("Stop this");
  expect(waiting.has("m1")).toBe(true);
});

// witness: apps/web/src/components/ChatView.logic.ts |       back.byAnother !== true && →
it("RPB-OTHERS-STOP: A waiting message a Stop pressed elsewhere cancelled returns once to the composer of the one who sent it, when that composer is empty, and another person's never to the one who pressed Stop; breaks: Ben's waiting words are gone from the conversation and stand in Ana's composer", () => {
  const ben = {
    messageId: "ben-1",
    text: "Also the header",
    withdrawn: true,
    byAnother: true as const,
    attachments: [],
  };
  const ana = { messageId: "ana-1", text: "Fix the footer", withdrawn: true, attachments: [] };
  const back: ReadonlyArray<EngineWordsBack> = [ana, ben];
  const screen = (takenBack: ReadonlyArray<string>, sent: ReadonlyArray<string>) => {
    const takenBackHere = new Set(takenBack);
    const sentHere = new Set(sent);
    return (composerHolds: boolean) => {
      const here = wordsBackHere({
        composerHolds,
        composerAimed: false,
        back,
        takenBackHere,
        sentHere,
      });
      return here === null ? null : wordsOf(here.items);
    };
  };
  // Ana's Stop marked every message her screen drew as waiting.
  const anas = screen(["ana-1", "ben-1"], ["ana-1"]);
  const bens = screen([], ["ben-1"]);
  // Ana stopped it in the sidebar or on another device: her send is marked, no withdrawal is.
  const anasSend = screen([], ["ana-1"]);
  const table = [
    ["Ana pressed Stop", anas(false), anas(false)],
    ["Ben, writing, then done", bens(true), bens(false)],
    ["Ben, once they are back", bens(false), bens(false)],
    ["Ana, stopped elsewhere", anasSend(false), anasSend(false)],
  ];
  expect(table).toEqual([
    ["Ana pressed Stop", "Fix the footer", null],
    ["Ben, writing, then done", null, "Also the header"],
    ["Ben, once they are back", null, null],
    ["Ana, stopped elsewhere", "Fix the footer", null],
  ]);

  // The agent moved Ben's message behind its turn: his mark is of the id he sent it under.
  const moved = wordsBackHere({
    composerHolds: false,
    composerAimed: false,
    back: [{ ...ben, messageId: "moved-1", sentId: "ben-1" }],
    takenBackHere: new Set<string>(),
    sentHere: new Set(["ben-1"]),
  });
  expect(moved === null ? null : wordsOf(moved.items)).toBe("Also the header");
});

// witness: apps/web/src/components/ChatView.logic.ts | const aim = input.composerAimed ? undefined : commonAim(sent); → const aim = commonAim(sent);
it("RPB-REFUSED-AIM: Refused words go back with the Draft they were aimed at when every one of them names it and the composer is aimed at none; breaks: a fix asked of Draft #7 goes again as plain words, or a message about something else goes to #7", () => {
  const about = { kind: "change" as const, appId: "app-1", number: 7 };
  const message = (messageId: string, aim?: EngineWordsBack["about"]): EngineWordsBack => ({
    messageId,
    text: messageId,
    withdrawn: false,
    attachments: [],
    ...(aim === undefined ? {} : { about: aim }),
  });
  const aim = (back: ReadonlyArray<EngineWordsBack>, composerAimed = false) =>
    wordsBackHere({
      composerHolds: false,
      composerAimed,
      back,
      takenBackHere: new Set(),
      sentHere: new Set(back.map(({ messageId }) => messageId)),
    })?.aim;
  expect(aim([message("m1", about)])).toEqual(about);
  expect(aim([message("m1", about), message("m2", { ...about })])).toEqual(about);
  expect(aim([message("m1", about), message("m2")])).toBeUndefined();
  expect(aim([message("m1", about), message("m2", { ...about, number: 8 })])).toBeUndefined();
  expect(aim([message("m1", about)], true)).toBeUndefined();
});

// witness: apps/web/src/components/ChatView.logic.ts | if (back.taken !== true) return true; → if (back.taken !== undefined) return true;
it("RPB-TAKEN: Words another window took go into no box and leave no mark here, and Try again still takes them out of the one that holds them; breaks: the same words stand in two windows and go to the agent twice, or stay in the box after Try again sent them", () => {
  const refused: EngineWordsBack = {
    messageId: "m1",
    text: "Fix the footer",
    withdrawn: false,
    attachments: [],
  };
  const taken: EngineWordsBack = { ...refused, taken: true };
  const takenBackHere = new Set(["m2"]);
  const sentHere = new Set(["m1", "m2"]);
  const here = (back: ReadonlyArray<EngineWordsBack>) =>
    wordsBackHere({
      composerHolds: false,
      composerAimed: false,
      back,
      takenBackHere,
      sentHere,
    });
  expect(here([taken, { ...taken, messageId: "m2", withdrawn: true }])).toBeNull();
  expect([...takenBackHere, ...sentHere]).toEqual([]);
  // The try that says them is refused: they are nobody's again, and no mark here claims them.
  expect(here([refused])).toBeNull();
  const again: EngineWordsBack = { ...refused, saidAgain: true };
  expect(takenUpSince([taken], [again])).toEqual([again]);
});

const cameBack = (
  messageId: string,
  kept: Partial<NonNullable<EngineWordsBack["kept"]>> = {},
  more: Partial<EngineWordsBack> = {},
): EngineWordsBack => ({
  messageId,
  text: messageId,
  withdrawn: kept.stoppedBy !== undefined,
  attachments: [],
  runId: `run-${messageId}`,
  itemId: `item-${messageId}`,
  // As the Mate records it: her session's subject, never the bare id the page knows her by.
  kept: { author: "zerops-user:ana", ...kept },
  ...more,
});

// witness: apps/web/src/components/ChatView.logic.ts |       recordedPersonId(kept.author) === input.viewer && → true &&
it("RPB-OFFER: A message a Mate keeps for its author fills only the empty box of the page that itself stopped or sent it; everywhere else, after a reload and where another person stopped it, its author alone is offered it with what brought it back; breaks: Ben stops Ana's words and her phone never learns of them, or they appear in her box unasked", () => {
  const marks = (
    ids: ReadonlyArray<string>,
    here: boolean,
  ): Parameters<typeof wordsBackHere>[0]["sentHere"] => {
    const set = new Set(ids);
    return {
      add: (id: string) => set.add(id),
      delete: (id: string) => set.delete(id),
      here: (id: string) => here && set.has(id),
    };
  };
  const fills = (back: EngineWordsBack, here: boolean, composerHolds = false) =>
    wordsBackHere({
      composerHolds,
      composerAimed: false,
      back: [back],
      takenBackHere: marks([back.messageId], here),
      sentHere: marks([back.messageId], here),
      offers: true,
    }) !== null;
  const own = cameBack("own", { stoppedBy: "ana" });
  const bens = cameBack("bens", { stoppedBy: "ben" }, { byAnother: true });
  const refused = cameBack("refused", { why: "Claude is signed out." });
  expect({
    ownStop: [fills(own, true), fills(own, true, true), fills(own, false)],
    bensStop: [fills(bens, true), fills(bens, false)],
    refused: [fills(refused, true), fills(refused, true, true), fills(refused, false)],
  }).toEqual({
    ownStop: [true, false, false],
    bensStop: [false, false],
    refused: [true, false, false],
  });

  const offer = (
    back: ReadonlyArray<EngineWordsBack>,
    viewer: string | undefined = "ana",
    inBox: ReadonlyArray<string> | null = [],
  ) => {
    const said = wordsBackOffer({ back, viewer, inBox });
    return said && [said.items.map(({ messageId }) => messageId), said.stoppedBy, said.why];
  };
  expect(offer([bens])).toEqual([["bens"], "ben", null]);
  expect(offer([refused])).toEqual([["refused"], null, "Claude is signed out."]);
  expect(offer([bens, refused])).toEqual([["bens", "refused"], null, null]);
  expect(offer([bens], "ben")).toBeNull();
  // Archived, no composer stands to take them: Restore comes first.
  expect(offer([bens], "ana", null)).toBeNull();
  expect(offer([bens, refused], "ana", ["bens"])).toEqual([
    ["refused"],
    null,
    "Claude is signed out.",
  ]);
  expect(
    offer([
      { ...bens, taken: true },
      { ...refused, saidAgain: true },
    ]),
  ).toBeNull();
  // An older Mate keeps nothing for anyone.
  const { kept: _kept, ...old } = bens;
  expect(offer([old])).toBeNull();
});

/** A focused button, drawn with a keyboard focus ring or without one. */
const button = (focusRing: boolean) => ({
  tagName: "BUTTON",
  closest: () => null,
  getAttribute: () => null,
  matches: (selector: string) => focusRing && selector === ":focus-visible",
});

// witness: apps/web/src/components/ChatView.logic.ts | if (activeElement !== focusedOnLeave && activeElement.matches(":focus-visible")) return false; → if (activeElement === focusedOnLeave && activeElement.matches(":focus-visible")) return false;
it("RPB-TAB-IN: Tabbing into the app from the browser's toolbar keeps focus on the control it reaches, while a button that held focus when the window was left still yields to the composer; breaks: the composer steals the keyboard from the first Tab", () => {
  const tabbedTo = button(true);
  expect(shouldRefocusComposerOnWindowFocus(tabbedTo, null, null)).toBe(false);
  const restored = button(true);
  expect(shouldRefocusComposerOnWindowFocus(restored, null, restored)).toBe(true);
  expect(shouldRefocusComposerOnWindowFocus(button(false), null, null)).toBe(true);
});

// The snapshot a Mate reports for an enabled Antigravity before its first check answers.
const beforeFirstCheck: ServerProvider = {
  instanceId: ProviderInstanceId.make("antigravity"),
  driver: ProviderDriverKind.make("antigravity"),
  enabled: true,
  installed: false,
  version: null,
  status: "warning",
  auth: { status: "unknown" },
  checkedAt: "2026-12-11T09:00:00.000Z",
  models: [],
  inventory: "pending",
  slashCommands: [],
  skills: [],
};

// witness: apps/web/src/components/ChatView.logic.ts | if (agentInstall(provider) === "missing") { → if (!provider.installed) {
it("RPB-AGY-CHECKING: Send never asks to install Antigravity while its first check has not answered, and does once it is checked as not installed; breaks: a just-started Mate tells the person to install an agent it has", () => {
  expect(getAntigravitySendBlockReason(beforeFirstCheck, null)).toBeNull();
  const { inventory: _answered, ...checkedMissing } = beforeFirstCheck;
  expect(getAntigravitySendBlockReason(checkedMissing, null)).toContain("Install Antigravity");
});

// witness: apps/web/src/components/ChatView.logic.ts |     (latestUserMessageChanged && input.latestUserMessage?.queued === true) || →     false ||
it("RPB-HELD-SEND: A message sent into a conversation whose queue a usage limit holds is taken once it stands there queued, though no run starts and its session does not move, while one not queued is still on its way; breaks: the composer spins and the limit's Continue is gone until a reload", () => {
  const before = { messages: [], latestTurn: null, session: null } as unknown as Thread;
  const taken = (queued: boolean) =>
    hasServerAcknowledgedLocalDispatch({
      localDispatch: createLocalDispatchSnapshot(before),
      phase: "ready",
      latestTurn: null,
      latestUserMessage: { id: MessageId.make("sent"), ...(queued ? { queued: true } : {}) },
      session: null,
      hasPendingApproval: false,
      hasPendingUserInput: false,
      threadError: null,
    });
  expect([taken(true), taken(false)]).toEqual([true, false]);
});

// witness: apps/web/src/components/ChatView.logic.ts | sendableTerminalContextCount: contextsSendableAlone(sendableTerminalContexts).length, → sendableTerminalContextCount: sendableTerminalContexts.length,
it("RPB-POINTED-ALONE: A message holding only what the design's canvas points at, with no word, is nothing to send, while the same with words, or a terminal's lines alone, are sent; breaks: an Enter after the selection joined the box sends the Mate a wordless message and starts a turn", () => {
  const context = (kind: "design" | "terminal") => ({
    id: kind,
    threadId: ThreadId.make("conversation"),
    createdAt: "2026-12-23T12:00:00.000Z",
    terminalId: kind,
    terminalLabel: kind === "design" ? "Story" : "Terminal 1",
    lineStart: 1,
    lineEnd: 1,
    text: kind === "design" ? "<section>Story</section>" : "npm run build",
    ...(kind === "design" ? { kind, pointed: true as const } : {}),
  });
  const sendable = (prompt: string, kind: "design" | "terminal") =>
    deriveComposerSendState({ prompt, imageCount: 0, terminalContexts: [context(kind)] })
      .hasSendableContent;
  expect(sendable("", "design")).toBe(false);
  expect(sendable("  ", "design")).toBe(false);
  expect(sendable("Make it taller", "design")).toBe(true);
  expect(sendable("", "terminal")).toBe(true);
});

// witness: apps/web/src/components/ChatView.logic.ts | '[role="dialog"], [role="alertdialog"], [data-slot$="-popup"], [data-terminal-owner], [role="application"], [data-right-panel-page="design"]', → '[role="dialog"], [role="alertdialog"], [data-slot$="-popup"], [data-terminal-owner], [data-right-panel-page="design"]',
it("RPB-CANVAS-KEEPS: Coming back to the window keeps the keys on a design's canvas, or a press in its bars, its columns or its page, where they were; breaks: T, V and ⌘Z meant for the design become words in the message to the Mate after a look at another tab", () => {
  // Inside the canvas: `closest` finds it as a selector list does, by any of its parts.
  const inCanvas = (tagName: string) => ({
    tagName,
    closest: (selectors: string) =>
      selectors.split(",").some((one) => one.trim() === '[role="application"]') ? {} : null,
    getAttribute: (name: string) => (name === "role" && tagName === "DIV" ? "application" : null),
    matches: () => false,
  });
  const canvas = inCanvas("DIV");
  expect(shouldRefocusComposerOnWindowFocus(canvas, null, canvas)).toBe(false);
  const barPress = inCanvas("BUTTON");
  expect(shouldRefocusComposerOnWindowFocus(barPress, null, barPress)).toBe(false);
  // A press on the design's page around the canvas, its head or its list.
  const onPage = {
    ...button(false),
    closest: (selectors: string) =>
      selectors.split(",").some((one) => one.trim() === '[data-right-panel-page="design"]')
        ? {}
        : null,
  };
  expect(shouldRefocusComposerOnWindowFocus(onPage, null, onPage)).toBe(false);
  expect(shouldRefocusComposerOnWindowFocus(button(false), null, null)).toBe(true);
});

// witness: apps/web/src/components/ChatView.logic.ts | back.saidAgain !== true && →
it("RPB-REFUSED-TAKENUP: A refused message a Try again says goes back to no composer and keeps its mark, so it comes back when that try is refused too; it is taken up once, as the try begins, never when it was already said again as the conversation was read; breaks: a message Try again sent returns to the composer and goes twice", () => {
  const refused: EngineWordsBack = {
    messageId: "m1",
    text: "Fix the footer",
    withdrawn: false,
    attachments: [],
  };
  const again: EngineWordsBack = { ...refused, saidAgain: true };
  const sentHere = new Set(["m1"]);
  const here = (back: EngineWordsBack) =>
    wordsBackHere({
      composerHolds: false,
      composerAimed: false,
      back: [back],
      takenBackHere: new Set(),
      sentHere,
    });
  expect(here(again)).toBeNull();
  expect(wordsOf(here(refused)?.items ?? [])).toBe("Fix the footer");
  expect(takenUpSince([refused], [again])).toEqual([again]);
  expect(takenUpSince([again], [again])).toEqual([]);
  expect(takenUpSince([], [again])).toEqual([]);
});

// witness: apps/web/src/components/ChatView.logic.ts | back.pressed !== true && →
it("RPB-PRESSED: Words a press took back come to the composer whose press it was, never to the one that sent them; breaks: one message stands in the box of two devices, or comes back to one a second time", () => {
  const back: EngineWordsBack = {
    messageId: "m1",
    text: "Fix the footer",
    withdrawn: true,
    attachments: [],
    pressed: true,
  };
  const here = (takenBackHere: ReadonlyArray<string>) =>
    wordsBackHere({
      composerHolds: false,
      composerAimed: false,
      back: [back],
      takenBackHere: new Set(takenBackHere),
      sentHere: new Set(["m1"]),
    });
  expect(here([])).toBeNull();
  expect(wordsOf(here(["m1"])?.items ?? [])).toBe("Fix the footer");
});

// witness: apps/web/src/components/ChatView.logic.ts |     !input.hasQueuedMessages && →
it("RPB-FIRSTWAITS: A new conversation whose first message waits to go again stands as a conversation, the message in it, and is the empty page again once it is taken back; breaks: the connection drops as the first message goes, and the page shows an empty new conversation with the person's words nowhere on it", () => {
  const draft = {
    isLocalDraftThread: true,
    hasTimelineEntries: false,
    isWorking: false,
    draftHeroDockRequested: false,
    backgroundSubmissionPending: false,
  };
  expect(resolveDraftHeroState({ ...draft, hasQueuedMessages: true })).toBe(false);
  expect(resolveDraftHeroState({ ...draft, hasQueuedMessages: false })).toBe(true);
});

const ownWords = cameBack("own", { why: "Claude is signed out." });
/** How Send again on `ownWords`' message goes, as the Mate's list has it. */
const againBy = (
  from: Partial<Parameters<typeof sendAgainBy>[1]> = {},
  words: "kept" | "part" | null = "kept",
) =>
  sendAgainBy(
    {
      id: MessageId.make("own"),
      notDelivered: { state: "refused", ...(words === null ? {} : { words }) },
    },
    { back: [ownWords], keeps: true, inBox: [], ...from },
  );

// witness: apps/web/src/components/ChatView.logic.ts |   return back.taken === true || back.saidAgain === true ? { by: "none" } : { by: "offer", back }; →   return { by: "copy" };
it("RPB-AGAIN-OFFER: Send again on words their Mate keeps and no composer has goes the offer's way, and in the box that has them already it only shows them; breaks: a copy is sent, the offer stays and the words go twice", () => {
  expect(againBy()).toEqual({ by: "offer", back: ownWords });
  expect(againBy({ inBox: ["own"], back: [{ ...ownWords, taken: true }] })).toEqual({ by: "box" });
});

// witness: apps/web/src/components/ChatView.logic.ts |   return back.taken === true || back.saidAgain === true ? { by: "none" } : { by: "offer", back }; →   return { by: "offer", back };
it("RPB-AGAIN-TAKEN: Words another composer took, or a Try again said, have no Send again; breaks: Ana's phone has the words and her laptop sends a copy of them too", () => {
  expect(againBy({ back: [{ ...ownWords, taken: true }] })).toEqual({ by: "none" });
  expect(againBy({ back: [{ ...ownWords, saidAgain: true }] })).toEqual({ by: "none" });
});

// witness: apps/web/src/components/ChatView.logic.ts | if (from.inBox === null) return { by: "none" }; → if (from.inBox === null) return { by: "waits" };
it("RPB-AGAIN-ARCHIVED: In an archived conversation no message has a Send again, kept by its Mate or not; breaks: the press puts a copy into a composer that is not there, and it goes by itself after Restore", () => {
  expect(againBy({ inBox: null })).toEqual({ by: "none" });
  expect(againBy({ inBox: null, back: [] }, null)).toEqual({ by: "none" });
});

// witness: apps/web/src/components/ChatView.logic.ts |   if (from.keeps === undefined || words === "part") return { by: "waits" }; →
it("RPB-AGAIN-UNREAD: While the page cannot read who holds the words, Send again waits and makes no copy: the Mate's abilities unread, its list without a message it keeps, or only the start of the words here; breaks: a press in the first second after a reload sends a copy of words the Mate offers, or the first 16 KB of a long message", () => {
  expect(againBy({ keeps: undefined, back: [] })).toEqual({ by: "waits" });
  expect(againBy({ keeps: undefined, back: [] }, null)).toEqual({ by: "waits" });
  expect(againBy({ back: [] })).toEqual({ by: "waits" });
  expect(againBy({ back: [] }, "part")).toEqual({ by: "waits" });
});

// witness: apps/web/src/components/ChatView.logic.ts |   if (words === undefined && back?.itemId === undefined) return { by: "copy" }; →
it("RPB-AGAIN-COPY: Only words its Mate does not keep are copied: a message sent into a run that its agent refused or may not have; breaks: Send again under such a message never wakes", () => {
  expect(againBy({ back: [] }, null)).toEqual({ by: "copy" });
});

// witness: apps/web/src/components/ChatView.logic.ts |   if (from.keeps === false) return { by: "none" }; →
it("RPB-AGAIN-OLDMATE: Under a Mate older than the sends that go once, a message its agent did not get has no Send again, as before it; breaks: the button stays after its press, and the next press sends the message a second time", () => {
  const older: { wordsBack: boolean; sendInto?: boolean } = { wordsBack: true };
  const keeps = mateKeepsSends(older);
  expect(keeps).toBe(false);
  const { kept: _kept, runId: _runId, itemId: _itemId, ...old } = ownWords;
  expect(againBy({ keeps, back: [] }, null)).toEqual({ by: "none" });
  expect(againBy({ keeps, back: [old] }, null)).toEqual({ by: "none" });
  expect(againBy({ keeps, back: [] }, "part")).toEqual({ by: "none" });
  expect(mateKeepsSends({ ...older, sendInto: true })).toBe(true);
  expect(mateKeepsSends(undefined)).toBeUndefined();
});
