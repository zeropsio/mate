import { handOffers, now } from "@t3tools/shared/__fixtures__/changeOffers";
import { rowLook } from "./projectAutomation/taskBoard.logic";
import { projectProduction } from "@t3tools/client-runtime/data/projections/project";
import type { SetupMerged } from "@t3tools/client-runtime/zerops/phaseWords";
import { workLiveStop } from "@t3tools/client-runtime/zerops/work/workLadder";
import { changeCard, type CardFacts } from "@t3tools/client-runtime/zerops/work/changeCard";
import type { DraftMark } from "@t3tools/client-runtime/data/projections/work";
import { handedMarks } from "@t3tools/client-runtime/data/projections/work/__fixtures__/handedWork";
import { mateBar } from "@t3tools/client-runtime/zerops/mateBar";
import { changeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import { expect, it } from "vite-plus/test";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { HqNavigationChange } from "@t3tools/shared/hqStream";
import { ReleaseHistory } from "@t3tools/shared/hqRelease";
import { changeWorkKey } from "@t3tools/shared/hqWork";
import { Schema } from "effect";
import {
  knownCopies,
  pooledDraftRead,
  previewStageRead,
} from "@t3tools/client-runtime/zerops/__fixtures__/addressFacts";
import { readyNext } from "@t3tools/client-runtime/zerops/__fixtures__/nextRelease";
import {
  stageNoticeEvidence,
  stageNoticePlacement,
} from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import { droppedRepair, mergedRepair } from "~/design/mate-notice.fixtures";
import type { TimelineEntry } from "~/session-logic";
import {
  changeNoticeRows,
  changeStandingLine,
  changeReviewActions,
  currentWorkLine,
  flowStandingLine,
  markedLine,
} from "@t3tools/client-runtime/zerops";
import { mateAddressSites } from "@t3tools/client-runtime/data";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { flowChange } from "@t3tools/client-runtime/zerops/projectFlow";
import { poolPairsOf } from "@t3tools/client-runtime/zerops/serviceMap";
import {
  changeDetailLiteral,
  changeNoticeLiterals as N,
  navigationStandingLiteral,
  navigationStandingLiterals,
  readyDraftReader,
  standingLiterals as L,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { deriveTimelineEntries } from "~/session-logic";
import {
  conversationChangeNotices,
  conversationReleases,
  mateChangesByNumber,
} from "~/zerops/useZeropsChangeLandedEvents";
import { deriveMessagesTimelineRows } from "../chat/MessagesTimeline.logic";
import { notNowWords } from "../ask/ask.logic";
import { chatStandingRow } from "../chat/runResult.logic";
import { overviewSections } from "./projectAutomation/boardChanges.logic";
import { releaseOfferProcess, releaseOfferView } from "./proposal/productionAsk.logic";
import { processSteps } from "@t3tools/client-runtime/zerops/work/processSteps";

// witness: packages/shared/src/hqRelease.ts | removed: Schema.optionalKey(Schema.Array(ReleaseHistoryChange)), →
it("MN274: A completed rollback appears in the conversation of work that it removes", () => {
  const history = Schema.decodeSync(ReleaseHistory)({
    ranges: [],
    changes: [],
    removed: [{ number: 3, title: "Make a wider table" }],
    commitCount: 0,
    outsideCommitCount: 0,
  });
  const taggedAt = "2026-11-30T08:30:00.000Z";
  const event = {
    key: "release-ended:v0.1.2:live",
    tag: "v0.1.2",
    taggedAt,
    outcome: "live",
    rollbackOf: "v0.1.0",
    endedAt: "2026-11-30T08:40:00.000Z",
    cause: undefined,
    stillRuns: undefined,
  } as const;
  const input = {
    events: [event],
    releases: [{ tag: event.tag, taggedAt, history }],
    messages: [{ text: "", createdAt: "2026-11-30T08:00:00.000Z" }],
    hqAddress: undefined,
    asks: [],
  };
  expect(conversationReleases({ ...input, mine: new Set([3]) })).toEqual([event]);
  expect(conversationReleases({ ...input, mine: new Set([4]) })).toEqual([]);
});

const decodeHistory = Schema.decodeSync(ReleaseHistory);

// witness: apps/web/src/zerops/useZeropsChangeLandedEvents.ts |     const again = its && rolledOut && event.outcome === "live"; →     const again = false as boolean;
it("MN-BACK-AGAIN: A release that puts a Mate's work back live after a roll back took it out is told in its conversation after the roll back, and one that only carried its work is not; breaks: the conversation's last release line says production was rolled back while a newer release runs", () => {
  const history = (changes: ReadonlyArray<number>, removed: ReadonlyArray<number>) =>
    decodeHistory({
      ranges: [],
      changes: changes.map((number) => ({ number, title: `Change ${String(number)}` })),
      removed: removed.map((number) => ({ number, title: `Change ${String(number)}` })),
      commitCount: 0,
      outsideCommitCount: 0,
    });
  const ended = (tag: string, at: string, rollbackOf?: string) =>
    ({
      key: `release-ended:${tag}:live`,
      tag,
      taggedAt: `2026-11-30T${at}:00.000Z`,
      outcome: "live",
      ...(rollbackOf === undefined ? {} : { rollbackOf }),
      endedAt: `2026-11-30T${at}:30.000Z`,
      cause: undefined,
      stillRuns: undefined,
    }) as const;
  const v18 = ended("v0.1.18", "08:30");
  const v17 = ended("v0.1.17", "08:20", "v0.1.15");
  const v16 = ended("v0.1.16", "08:10");
  const told = conversationReleases({
    events: [v18, v17, v16],
    releases: [
      { tag: v18.tag, taggedAt: v18.taggedAt, history: history([3], []) },
      { tag: v17.tag, taggedAt: v17.taggedAt, history: history([], [3]) },
      { tag: v16.tag, taggedAt: v16.taggedAt, history: history([3], []) },
    ],
    messages: [{ text: "", createdAt: "2026-11-30T08:00:00.000Z" }],
    hqAddress: undefined,
    asks: [],
    mine: new Set([3]),
  });
  expect(told.map(({ tag }) => tag)).toEqual(["v0.1.18", "v0.1.17"]);
});

// witness: apps/web/src/zerops/useZeropsChangeLandedEvents.ts |     if (!asked.has(event.tag) && ((its && event.outcome === "failed") || back || again)) →     if ((its && event.outcome === "failed") || back || again)
it("MN-ASKED-ONCE: A release made after a conversation's release ask is said by that ask's card alone and never also as a line, while one that failed with the Mate's work before anyone asked there still is; breaks: one release is said twice in a conversation, by its card and by a line under it", () => {
  const history = decodeHistory({
    ranges: [],
    changes: [{ number: 3, title: "Change 3" }],
    removed: [],
    commitCount: 0,
    outsideCommitCount: 0,
  });
  const failed = (tag: string, at: string) =>
    ({
      key: `release-ended:${tag}:failed`,
      tag,
      taggedAt: `2026-11-30T${at}:00.000Z`,
      outcome: "failed",
      endedAt: `2026-11-30T${at}:30.000Z`,
      cause: undefined,
      stillRuns: undefined,
    }) as const;
  const before = failed("v0.1.2", "08:10");
  const after = failed("v0.1.3", "08:30");
  const told = conversationReleases({
    events: [before, after],
    releases: [
      { tag: after.tag, taggedAt: after.taggedAt, history },
      { tag: before.tag, taggedAt: before.taggedAt, history },
    ],
    messages: [{ text: "", createdAt: "2026-11-30T08:00:00.000Z" }],
    hqAddress: undefined,
    asks: ["2026-11-30T08:20:00.000Z"],
    mine: new Set([3]),
  });
  expect(told.map(({ tag }) => tag)).toEqual(["v0.1.2"]);
});

// witness: apps/web/src/components/zerops/proposal/productionAsk.logic.ts |   if (!input.releasesRead) return view({ kind: "reading" }); →   if (!input.releasesRead && input.newerAsk) return view({ kind: "reading" });
it("MN-ENDED-UNREAD: A release card whose releases HQ has not answered yet offers no Review release and says no waiting, and once HQ answers it says its release went live; breaks: an ended release card flashes Reading what waits for production with a greyed Review release on a cold load", () => {
  const event = {
    key: "release-ended:v0.1.1:live",
    tag: "v0.1.1",
    taggedAt: "2026-12-12T15:39:33.000Z",
    outcome: "live",
    endedAt: "2026-12-12T15:41:00.000Z",
    cause: undefined,
    stillRuns: undefined,
  } as const;
  const base = {
    params: { head: "f".repeat(40), suggestion: "v0.1.1" },
    askedAt: "2026-12-12T15:30:00.000Z",
    newerAsk: false,
    decision: undefined,
    decisionKnown: true,
    by: null,
    at: null,
  };
  // HQ's offer answered first: it still offers the release whose rollout the releases read ends.
  const offer = {
    head: "f".repeat(40),
    suggestion: "v0.1.1",
    next: readyNext,
    mayRelease: true,
  };
  const cold = releaseOfferView({
    ...base,
    live: offer,
    releases: [],
    ended: [],
    releasesRead: false,
  });
  const read = releaseOfferView({
    ...base,
    live: undefined,
    releases: [event],
    ended: [event],
    releasesRead: true,
  });
  const offerUnread = releaseOfferView({
    ...base,
    live: undefined,
    releases: [],
    ended: [],
    releasesRead: true,
  });
  expect([
    cold.state.kind,
    cold.blocked,
    read.state.kind,
    offerUnread.state.kind,
    offerUnread.blocked,
  ]).toEqual(["reading", undefined, "done", "reading", undefined]);
});

// witness: apps/web/src/components/zerops/proposal/productionAsk.logic.ts |   if (!input.decisionKnown) return view({ kind: "reading" }); →   if (!input.releasesRead || !input.decisionKnown) return view({ kind: "reading" });
it("MN-ASK-PUTOFF: A release card the person put off says Not now by whom, though it reads the releases no more; breaks: after Not now the card stands empty for good, as if it still read", () => {
  const ask = releaseOfferView({
    params: { head: "f".repeat(40), suggestion: "v0.1.4" },
    askedAt: "2026-12-29T16:05:00.000Z",
    live: undefined,
    ended: [],
    releases: [],
    releasesRead: false,
    newerAsk: false,
    decision: { state: "declined", at: "2026-12-29T16:09:00.000Z" },
    decisionKnown: true,
    by: "Dana",
    at: "17:09",
  });
  expect(ask.state).toEqual({ kind: "notNow", words: notNowWords("Dana", "17:09") });
});

// witness: apps/web/src/components/zerops/proposal/productionAsk.logic.ts |     if (went.standing === "not_known") →     if (went.standing === "failed")
it("MN-ASK-UNKNOWN: A release card whose release's deploy ended unknown says so with its version, whatever HQ offers next or sends meanwhile; breaks: the card waits for ever for an end nobody can tell, or takes another release for its own", () => {
  const ask = releaseOfferView({
    params: { head: "f".repeat(40), suggestion: "v0.1.1" },
    askedAt: "2026-12-12T15:30:00.000Z",
    live: {
      head: "e".repeat(40),
      suggestion: "v0.1.3",
      next: { ...readyNext, word: "releasing", inFlight: "v0.1.2" },
      mayRelease: true,
    },
    ended: [],
    releases: [{ tag: "v0.1.1", taggedAt: "2026-12-12T15:39:33.000Z", standing: "not_known" }],
    releasesRead: true,
    newerAsk: false,
    decision: undefined,
    decisionKnown: true,
    by: null,
    at: null,
  });
  expect(ask.state).toEqual({
    kind: "done",
    words: "Released as v0.1.1 · deploy status unknown",
  });
});

// witness: apps/web/src/components/zerops/proposal/productionAsk.logic.ts |     return moves || next?.inFlight === went.tag →     return moves || next !== undefined
it("MN-ROLLOUT-WORD: A release card says its release goes live only while HQ's rollout carries it; breaks: a finished release card says v0.1.1 goes live while production's standing is still unread", () => {
  const offer = (inFlight: string | null) => ({
    head: "f".repeat(40),
    suggestion: "v0.1.1",
    next: { ...readyNext, word: "releasing", inFlight, may: [] },
    mayRelease: true,
  });
  const input = {
    params: { head: "f".repeat(40), suggestion: "v0.1.1" },
    askedAt: "2026-12-12T15:30:00.000Z",
    ended: [],
    releases: [{ tag: "v0.1.1", taggedAt: "2026-12-12T15:39:33.000Z" }],
    releasesRead: true,
    newerAsk: false,
    decision: undefined,
    decisionKnown: true,
    by: null,
    at: null,
  };
  const unread = releaseOfferView({ ...input, live: offer(null) });
  const rolling = releaseOfferView({ ...input, live: offer("v0.1.1") });
  expect([unread.state.kind, rolling.state.kind, rolling.suggestion]).toEqual([
    "reading",
    "working",
    "v0.1.1",
  ]);
});

// witness: apps/web/src/components/zerops/proposal/productionAsk.logic.ts |   if (review || first) return view({ kind: "waiting" }, { first }); →   if (review) return view({ kind: "waiting" }, { first });
it("MN-ASK-DOOR: A release card opens the press HQ's next release allows, the first Put live included, and where HQ holds the release says HQ's own reason; breaks: the first release reads as somebody else's, and a held one names no reason, or a card waits for somebody to release to a Production that runs outside Mate", () => {
  const ask = (next: Partial<typeof readyNext> | object, mayRelease = true) =>
    releaseOfferView({
      params: { head: "f".repeat(40), suggestion: "v0.1.0" },
      askedAt: "2026-12-12T15:30:00.000Z",
      live: {
        head: "f".repeat(40),
        suggestion: "v0.1.0",
        next: { ...readyNext, ...next },
        mayRelease,
      },
      ended: [],
      releases: [],
      releasesRead: true,
      newerAsk: false,
      decision: undefined,
      decisionKnown: true,
      by: null,
      at: null,
    });
  const held = {
    word: "held",
    line: "Its checks are still running.",
    may: [{ act: "review_release", not: "held" }],
  };
  const seen = [
    ask({}),
    ask({ word: "first_ready", may: [{ act: "put_live" }] }),
    ask(held),
    ask(held, false),
    ask({ word: "nothing", may: [] }),
    ask({ word: "first_making", may: [{ act: "put_live", not: "first_running" }] }),
    ...[true, false].map((mayRelease) =>
      ask(
        { word: "outside", label: "Production runs outside Mate", may: [{ act: "put_live" }] },
        mayRelease,
      ),
    ),
  ].map(({ state, first, blocked }) => [state.kind, first, blocked]);
  expect(seen).toEqual([
    ["waiting", false, undefined],
    ["waiting", true, undefined],
    ["waiting", false, "Its checks are still running."],
    ["othersToAnswer", false, undefined],
    ["replaced", false, undefined],
    ["working", false, undefined],
    ["replaced", false, undefined],
    ["replaced", false, undefined],
  ]);
});

// witness: apps/web/src/components/zerops/proposal/productionAsk.logic.ts |       return { ...base, ...pressed, at: "running", steps: steps ?? [] }; →       return { ...base, ...pressed, at: "running", steps: steps ?? RELEASE_STEPS_AHEAD };
it("MN-CARD-STEP: A release card on its way draws the step HQ says is under way, and while HQ names no step of it says only that it was started; breaks: a release to a Git repository, or one HQ has not planned yet, reads as waiting to build on its card", () => {
  const dana = { id: "dana", name: "Dana" };
  const stepOf = (steps: Parameters<typeof releaseOfferProcess>[0]["steps"]) => {
    const process = releaseOfferProcess({
      state: { kind: "working" },
      tag: "v0.1.1",
      steps,
      released: { by: dana, at: "2026-12-12T15:39:33.000Z" },
      frontDoor: undefined,
      git: false,
      watching: false,
    });
    if (process === undefined) throw new Error("no step to draw");
    const view = processSteps(process, { person: dana, now: 0, clock: () => "" });
    const step = view.steps[view.current];
    return step?.kind === "step" ? [step.key, step.mark] : [];
  };
  expect([
    stepOf(undefined),
    stepOf([
      { name: "build", state: "done", at: null },
      { name: "deploy", state: "now", at: null },
      { name: "check", state: "next", at: null },
      { name: "live", state: "next", at: null },
    ]),
  ]).toEqual([
    ["release", "done"],
    ["deploy", "running"],
  ]);
});

// witness: apps/web/src/components/zerops/proposal/productionAsk.logic.ts | outcome.historical === true || → false ||
it("MN275: A release ask describes a previous success in the past tense and names a rollback as a rollback", () => {
  const taggedAt = "2026-11-30T08:30:00.000Z";
  const event = {
    key: "release-ended:v0.1.2:live",
    tag: "v0.1.2",
    taggedAt,
    outcome: "live",
    endedAt: taggedAt,
    cause: undefined,
    stillRuns: undefined,
  } as const;
  const input = {
    params: { head: "f".repeat(40), suggestion: event.tag },
    askedAt: "2026-11-30T08:00:00.000Z",
    live: undefined,
    releases: [event],
    releasesRead: true,
    newerAsk: false,
    decision: undefined,
    decisionKnown: true,
    by: null,
    at: null,
  };
  expect(
    releaseOfferView({ ...input, ended: [{ ...event, historical: true }] }).state,
  ).toMatchObject({ kind: "done", words: "v0.1.2 went live" });
  expect(
    releaseOfferView({ ...input, ended: [{ ...event, rollbackOf: "v0.1.0" }] }).state,
  ).toMatchObject({ kind: "done", words: "Rolled back to v0.1.0" });
});

const groupId = "app";
const reader = {
  mateName: "Wren",
  mate: { id: "wren", name: "Wren", tint: "slate" },
  person: () => undefined,
  clock: (at: string) => at,
} as const;

// witness: apps/web/src/components/chat/runResult.logic.ts | const label = askToMerge ?? button; → const label = button;
it("MN306: The result box asks for the merge where the reader may ask and nobody is asked yet, opening Review on the list of whom to ask, and shows the change once somebody is; breaks: the box says nothing of whom it waits for.", () => {
  const offered = {
    ...handOffers("ask", "review"),
    now: { ...now, word: "mergeable-others" },
    facts: { side: "change" },
    seat: "ask",
  } as const;
  const change = {
    ...N.accepted,
    ...L.mergeableAuthorMayAsk,
    mergeCandidates: ["a"],
    said: offered,
  };
  const author = {
    ...reader,
    userId: "dana",
    person: (id: string) => (id === "ada" ? "Ada K." : undefined),
  };
  expect(chatStandingRow(change, groupId, author)?.action).toEqual({
    kind: "review",
    label: "Ask for a merge…",
    asksMerge: true,
    target: { kind: "change", groupId, number: change.number },
  });
  expect(
    chatStandingRow(
      {
        ...change,
        ...L.mergeableAuthorHasAsked,
        said: { ...offered, seat: null, now: { ...now, word: "asked-by-you" } },
        mergeAsks: [{ userId: "ada", by: "dana", at: change.updatedAt }],
      },
      groupId,
      author,
    )?.action,
  ).toMatchObject({ label: "View" });
});

// witness: apps/web/src/components/chat/runResult.logic.ts | const line = changeStandingLine({ ...facts, liveTag: releases?.live?.tag }, reader, placement); → const line = changeStandingLine(facts, reader, placement);
it("MN341: A merged change's line in its turn says where it runs now, on Stage or live in Production with the release it went out in, who merged it, and turns red where Stage did not take it; breaks: the conversation needs a line per step again to say the change is live, or who merged it takes a click.", () => {
  const { failed: change } = stageNoticeEvidence.changes;
  const { failed: job } = stageNoticeEvidence.jobs;
  const named = { ...reader, person: (id: string) => (id === "ada" ? "Ada K." : undefined) };
  const status = (row: ReturnType<typeof chatStandingRow>) => row?.change?.status;
  const merged = status(chatStandingRow(change, groupId, named));
  expect(merged?.place).toBeUndefined();
  expect(merged?.sentence).toContain("Ada K.");
  const live = status(
    chatStandingRow(
      {
        ...change,
        work: {
          key: `c:${change.number}`,
          title: "Work title",
          state: "live",
          stands: null,
        },
        releases: { before: [], live: { tag: "v0.1.0" } },
      },
      groupId,
      named,
    ),
  );
  expect(live?.place).toBe("production");
  expect(live?.word).toContain("v0.1.0");
  expect(live?.sentence).toContain("Ada K.");
  const work = {
    key: `c:${change.number}`,
    title: "Work title",
    state: "merged",
    stands: null,
    failed: ["stage"],
  } as const;
  const stage = status(
    chatStandingRow({ ...change, work }, groupId, named, stageNoticePlacement([job])),
  );
  expect(stage?.place).toBe("stage");
  expect(stage?.kind).toBe("failed");
  expect(merged?.kind).not.toBe("failed");
});

// witness: apps/web/src/components/chat/timelineRows/personRows.logic.ts | if (endedChanges.has(changeRoutePath(appId, number))) return null; → if (endedChanges.has(changeRoutePath(appId, number)) && fromMate.settled !== undefined) return null;
it("MN249: A Merge or Drop in the transcript also settles the repair notice for that exact change, and draws no row of its own: the change's box says how it ended", () => {
  const visible = (timelineEntries: ReadonlyArray<TimelineEntry>) =>
    deriveMessagesTimelineRows({
      runCards: {},
      timelineEntries,
      isWorking: false,
      activeTurnStartedAt: null,
    }).flatMap((row) =>
      row.kind === "mate-message"
        ? [row.id]
        : row.kind === "event" && row.event.type === "change-notice"
          ? [row.event.event.key]
          : [],
    );

  for (const { props } of [droppedRepair, mergedRepair]) {
    const [repair, ending] = props.timelineEntries;
    if (repair?.kind !== "message" || ending?.kind !== "change-notice")
      throw new Error("Expected a repair and its change outcome");
    expect(visible([repair, ending])).toEqual([]);
    expect(visible([repair])).toEqual([repair.id]);
    for (const other of [{ appId: "another-app" }, { number: 7 }]) {
      expect(
        visible([
          repair,
          {
            ...ending,
            event: { ...ending.event, changeRef: { ...ending.event.changeRef, ...other } },
          },
        ]),
      ).toEqual([repair.id]);
    }
  }
});

// witness: apps/web/src/components/chat/timelineRows/personRows.logic.ts | if (fromMate.kind === "notice" && noticeMoot(fromMate.about, fromMate.settled)) return null; → if (fromMate.kind === "answer") return null;
it("MN-ENDEDNOROW: A notice settled before its Mate was told, its change merged, dropped or moved on, takes no row in the conversation; breaks: a lone Merged #N or changed after it conflicted with main, or its empty gap, stands under the card that already says where the change is", () => {
  const [repair] = mergedRepair.props.timelineEntries;
  if (repair?.kind !== "message" || repair.message.mateMessage?.kind !== "notice")
    throw new Error("Expected a repair notice");
  const { mateMessage } = repair.message;
  const rows = (settled: "merged" | "closed" | "obsolete") =>
    deriveMessagesTimelineRows({
      runCards: {},
      timelineEntries: [
        { ...repair, message: { ...repair.message, mateMessage: { ...mateMessage, settled } } },
      ],
      isWorking: false,
      activeTurnStartedAt: null,
    }).filter((row) => row.kind === "mate-message").length;
  expect([rows("merged"), rows("closed"), rows("obsolete")]).toEqual([0, 0, 0]);
});

// witness: apps/web/src/components/chat/timelineRows/folds.logic.ts |   dropRows(rows, cardRanges, commentNotices(rows)); →
it("MN-COMMENTNOROW: The notice of a person's comment that no card quotes takes no row in the conversation, nor the time it came at; breaks: an empty gap, or a time over nothing, stands under the card until its Mate takes the comment", () => {
  const [repair] = mergedRepair.props.timelineEntries;
  if (repair?.kind !== "message" || repair.message.mateMessage?.kind !== "notice")
    throw new Error("Expected a repair notice");
  const about = {
    appId: "app",
    repo: "web",
    number: 31,
    branch: "greeting",
    head: "a".repeat(40),
    commentId: "comment",
  };
  const mateMessage = { id: repair.message.mateMessage.id, kind: "notice" as const, about };
  const { mateMessage: _notice, ...said } = repair.message;
  const earlier = new Date(Date.parse(repair.createdAt) - 3 * 3_600_000).toISOString();
  const rows = deriveMessagesTimelineRows({
    runCards: {},
    timelineEntries: [
      {
        ...repair,
        id: "earlier",
        createdAt: earlier,
        message: { ...said, createdAt: earlier, updatedAt: earlier, text: "Done." },
      },
      { ...repair, message: { ...repair.message, mateMessage } },
    ],
    isWorking: false,
    activeTurnStartedAt: null,
  });
  expect(rows.at(-1)).toMatchObject({ kind: "message", message: { text: "Done." } });
});

// witness: apps/web/src/components/chat/runResult.logic.ts | words: line.words ?? null, → words: line.step.explain ?? null,
it("MN182: The chat uses the strip's standing phrase and offers for each HQ answer; breaks: the chat says ready to merge above a strip that says it conflicts.", () => {
  const answer = {
    ...navigationStandingLiteral(7, "Title", L.baseDropped),
    next: { move: "review", who: ["a"] },
    said: {
      ...handOffers("review"),
      now: { ...now, word: "base-not-accepted", tone: "warning" },
      facts: { side: "change", reason: "base_not_accepted", related: 2 },
    },
  } as const;
  const pull = flowChange(changeDetailLiteral(answer), "https://hq.example");
  const [board] = overviewSections({
    changes: [pull],
    reader,
    marks: {
      "c:7": {
        stop: 1,
        title: "Title",
        tone: "failed",
        rung: "failed",
        now: "said",
        waits: false,
        word: "unfinished",
      },
    },
  }).inReview;
  expect(board?.status.sentence).toBe("Waits for #2.");
  expect(board?.tone).toBe("quiet");
  expect(
    rowLook({ item: { kind: "change", change: board!, work: "checked", task: null }, age: "" }).word
      ?.text,
  ).toBe("Waits for #2");
  expect(chatStandingRow(answer, groupId, reader)?.change?.status).toMatchObject({
    word: "waits for #2",
    sentence: board?.status.sentence,
  });
  const ready = {
    ...navigationStandingLiteral(8, "Title", L.ready),
    said: handOffers("accept", "review"),
    mateWork: { at: "changing", seen: null },
  };
  const detail = changeDetailLiteral(ready);
  const marks = handedMarks({ rows: [ready], ended: [detail], mate: reader.mate });
  expect(marks["c:8"]?.word).toBe(`${reader.mate.name} is changing it`);
  expect(
    markedLine(flowStandingLine(flowChange(detail, "https://hq.example"))!, marks["c:8"]).words,
  ).toBe(marks["c:8"]?.word);
  // The list and the card read the same answer twice, never as one object.
  const again = { ...ready, said: { ...ready.said, now: { ...ready.said.now } } };
  expect(markedLine(changeStandingLine(again)!, marks["c:8"]).words).toBe(marks["c:8"]?.word);
  const later = {
    ...ready,
    said: { ...ready.said, facts: { side: "draft", reason: "future" } },
  };
  expect(markedLine(changeStandingLine(later)!, marks["c:8"]).status.display).toEqual(now);
  const chats = navigationStandingLiterals.map((change) =>
    chatStandingRow(change, groupId, reader),
  );
  for (const [index, change] of navigationStandingLiterals.entries()) {
    const standing = changeStandingLine(change, reader)!;
    const chat = chats[index];
    expect(chat?.words).toBe(standing.words ?? null);
    if (standing.button === undefined) {
      expect(chat?.action).toBeNull();
    } else {
      // An ended change's box offers nothing in the chat: its number in the words opens it.
      if (["ended", "merged", "live"].includes(standing.step.state ?? ""))
        expect(chat?.action).toBeNull();
      else
        expect(chat?.action).toMatchObject({ kind: "review", target: { number: change.number } });
    }
  }
});

// witness: apps/web/src/components/chat/conversation.logic.ts | return event.phraseKey === "commented"; → return event.phraseKey !== "dropped";
it("MN183: Chat keeps each reader-visible Merge and Drop of a change it named once, in fact order, and draws none of them as a row: the change's box says how it stands; breaks: a merge is counted twice, a reader is told about a change they never saw, or a merge line lands under a turn it isn't about.", () => {
  const { acceptedVersion: _accepted, versions: _versions, ...record } = N.closedOnGitHub;
  const dropped = {
    ...record,
    ...L.droppedInMate,
    number: 2,
    closedAt: "2026-01-15T08:30:00.000Z",
  } satisfies HqChange;
  const otherThread = { ...N.closedOnGitHub, number: 3 };
  const mergedAsPartOf = {
    ...record,
    ...L.mergedAsPartOf,
    number: 4,
    closedAt: "2026-01-15T08:24:00.000Z",
  } satisfies HqChange;
  const { merge: _merge, ...merged } = N.merged;
  const notices = changeNoticeRows([merged, dropped, otherThread, merged, mergedAsPartOf], "mate");
  const placed = conversationChangeNotices(
    notices,
    [{ text: "", createdAt: record.openedAt }],
    undefined,
    new Set([1, 2, 4]),
    mateChangesByNumber([], "mate"),
  );
  const rows = deriveMessagesTimelineRows({
    runCards: {},
    timelineEntries: deriveTimelineEntries([], [], [], [], placed),
    isWorking: false,
    activeTurnStartedAt: null,
  });
  expect(placed.map((row) => `${row.changeRef.number} ${row.phraseKey}`)).toEqual([
    "1 merged",
    "4 merged",
    "2 dropped",
  ]);
  expect(rows.filter((row) => row.kind === "event")).toEqual([]);
  expect(
    conversationChangeNotices(
      notices,
      [{ text: "", createdAt: "2026-01-15T08:15:00.000Z" }],
      undefined,
      new Set([1]),
      mateChangesByNumber([], "mate"),
    ).map((row) => row.phraseKey),
  ).toEqual(["merged"]);
});

// witness: apps/web/src/zerops/useZeropsChangeLandedEvents.ts | if (change !== undefined) named.add(change.number); → if (change !== undefined && left.size > 0) named.add(change.number);
it("MN251: A conversation that names its Mate's change by number alone places that change's notices; breaks: a change merged or dropped after a chat named it never settles that chat's repair notice.", () => {
  const dropped = {
    ...N.closedOnGitHub,
    ...L.droppedInMate,
    number: 2,
    closedAt: "2026-01-15T08:30:00.000Z",
  } satisfies HqChange;
  const other = { ...dropped, repo: "api", mateProjectId: "another-mate" };
  const longer = { ...dropped, number: 21 };
  const placed = (
    text: string,
    changes: ReadonlyArray<HqChange> = [dropped, other, longer],
    createdAt: string = dropped.openedAt,
  ) =>
    conversationChangeNotices(
      changeNoticeRows(changes, "mate"),
      [{ text, createdAt }],
      undefined,
      new Set(),
      mateChangesByNumber(changes, "mate"),
    ).map(({ changeRef, phraseKey }) => `#${changeRef.number} ${phraseKey}`);

  expect(placed("Never merge Draft #2")).toEqual(["#2 dropped"]);
  expect(placed("#2 again: **#2**, (#2)", [dropped, dropped])).toEqual(["#2 dropped"]);
  expect(placed("Draft #2", [dropped], "2026-01-15T08:31:00.000Z")).toEqual([]);
  expect(placed("Draft #2", [other])).toEqual([]);
  for (const text of [
    "v#2 abc#2 ##2 #2x #3",
    "`#2`",
    "```\n#2 DONE 0.3s\n```",
    "```\n#2 DONE",
    "[#2](https://github.example/o/r/pull/2)",
    "https://elsewhere.example/#2",
  ])
    expect(placed(text)).toEqual([]);
  expect(placed("#21")).toEqual(["#21 dropped"]);
});

// witness: packages/client-runtime/src/zerops/mateAddresses.ts | draftDisposition(change) === "open"; → draftDisposition(change) === "open" && (change.may?.length ?? 0) > 0;
it("MN181: Each reader surface shows an HQ Draft with View and no author presses when may is empty; breaks: a colleague loses a Draft on one surface.", () => {
  const literal = navigationStandingLiteral(1, "Colours", readyDraftReader);
  const change = Schema.decodeSync(HqNavigationChange)(literal);
  const { acceptedVersion: _accepted, versions: _versions, ...record } = N.accepted;
  const firstAt = record.openedAt;
  const { value: lease } = pooledDraftRead;
  const { snapshots } = previewStageRead;
  const author = {
    ...record,
    ...L.ready,
    state: "open",
    title: change.title,
    body: "Bring back the original palette.",
    branch: lease.branch,
    authorUserId: "dana",
    revision: { heads: { web: "a".repeat(40) }, text: "words-1", state: "ready" },
  } satisfies HqChange;
  const detail = { ...author, ...readyDraftReader, work: literal.work! };
  const titled = reader;
  const overview = changeStandingLine(change, titled)!;
  const named = { ...titled, person: () => "Dana" };
  const yourApp = { runs: undefined, changes: [change], history: [detail] };
  const { sites } = mateAddressSites({
    projectId: "mate",
    routes: [],
    hostnames: snapshots.map(({ hostname }) => hostname),
    controlPlane: undefined,
    pools: [lease.pool],
    poolPairs: poolPairsOf(knownCopies({ services: snapshots })),
    repositories: [
      {
        role: "project",
        name: detail.repos[0]!.repo,
        url: lease.repo!,
        mainHead: null,
        updatedAt: firstAt,
        main: { branch: "main", head: null, movedAt: null, movedBy: null },
      },
    ],
    leases: [lease],
    yourApp,
  });
  const site = sites.find((service) => service.url === lease.devServers![0]!.url);
  // Its title is HQ's Work title, which only its detail record carries: this door reads navigation.
  expect(overview).toMatchObject({ number: change.number, button: "View" });
  expect(site?.kind).toBe("draft");
  expect(chatStandingRow(change, groupId, reader)).toMatchObject({
    action: { label: "View", target: { number: change.number } },
  });
  expect(
    currentWorkLine(
      {
        work: {
          key: changeWorkKey(change.number),
          state: "making",
          standing: change.standing,
          title: change.title,
          liveTag: null,
          busy: [],
          failed: [],
        },
      },
      [change],
      {},
    ),
  ).toMatchObject({ number: change.number, title: change.title, tone: "quiet", asks: false });
  const look = changeReviewLook(detail, undefined, false);
  expect(look).toMatchObject({ body: author.body, title: author.title, draft: true });
  expect(changeStandingLine(detail, { ...named, userId: "ada" })?.status.word).toBe(
    detail.said?.now.label,
  );
  expect(changeReviewActions(detail, look)).toEqual([]);
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | failed || waits || now.tone === "warning" → failed || waits || now.moving
it("MN557: A change wears the ink its card stands it in on every compact row: a list's row and the chat's result row, amber only where its card stands it failed or the reader's turn; breaks: a change that clashes with main for a reader it does not ask goes amber on one surface while its card stands it In review", () => {
  const changes = [
    navigationStandingLiteral(5, "Footer links", {
      ...L.conflictReader,
      said: L.conflictTold.said,
      // HQ tells its Mate at once: bringing main in is its next move.
      next: { who: "mate", move: "merge-main" },
    }),
    navigationStandingLiteral(6, "Contact form", L.rebuildFailedReader),
  ];
  const surfaces = changes.map((change) => {
    const pull = flowChange(changeDetailLiteral(change), "https://hq.example");
    return {
      list: flowStandingLine(pull)?.ink,
      chat: chatStandingRow(change, groupId, reader)?.tone,
    };
  });
  expect(surfaces).toEqual([
    { list: "busy", chat: "busy" },
    { list: "attention", chat: "failed" },
  ]);
});

/** What a setup change's card says of where it goes: merged on its status, before that on Merge. */
const setupCardSays = (
  appProduction: CardFacts["appProduction"],
  setupVerdict?: SetupMerged,
): { readonly card: string | undefined; readonly tip: string | undefined } => {
  const mate = { id: "wren", name: "Wren", tint: "violet" } as const;
  const owner = { id: "ada", name: "Ada" };
  const ada = { person: owner, now: 0, clock: () => "15:19" };
  const step = (state: "checked" | "merged") =>
    ({ state, word: "", tone: "quiet", waits: false }) as const;
  const work = { process: "work", mate, owner, setupVerdict } as const;
  const merged = changeCard({ ...work, step: step("merged"), at: "merged", setup: true }, ada, {
    appProduction,
  });
  const { press } = changeCard(
    {
      ...work,
      step: step("checked"),
      at: "setup",
      offered: {
        reading: handOffers("merge"),
        order: ["merge"],
        waits: true,
        accepts: [],
        check: undefined,
        mergeAsking: undefined,
      },
      by: "merger",
      merger: { kind: "person", person: owner },
      mayMerge: true,
    },
    ada,
    { appProduction },
  );
  return {
    card: merged.status?.says,
    tip: press !== undefined && "offers" in press ? press.offers[0]?.does : undefined,
  };
};

// witness: packages/client-runtime/src/zerops/phaseWords.ts |       ? `Production gets ${listWords(adds)} with its next release` →       ? "Production takes it with its next release"
it("MN-SETUPWHERE: A merged setup change says where it goes in one set of words, by whether its application's environments hold a Production and by HQ's verdict on its merge, on its card in the conversation and in its merge tip: with one, Production takes it with its next release (on the card, whose path names Production, only In the next release), gets the services it adds with its next release, and hears beside it what no release changes on its running services; with none, Production starts with it when the app is first put live; nothing while the environments are untold or Production is deployed outside Mate; and nothing of Stage, which differs between a change HQ landed and one a person merged; its merge and merged steps, which read no environments, say nothing of where it goes; its card has no Live stop where HQ's Work says no release carries it; breaks: a merge that adds a cache reads that Production takes it with its next release, one that makes a database highly available drops that it goes out or never says no release can make it so, an application with no Production reads that Production takes it with its next release, one surface says it differently from another, a surface says what Stage does with it, or its card waits on a Live stop no entry ever reaches", () => {
  // HQ's navigation record of the application, as far as its environments go.
  const told = (environments: ReadonlyArray<{ tier: string; target: { kind: string } }>) =>
    projectProduction.derive(
      { fact: () => ({ kind: "known", value: { environments, unreadEnvironments: [] } }) } as never,
      { orgId: "org", appId: "shop" },
    );
  const reads = {
    stands: told([
      { tier: "stage", target: { kind: "zerops" } },
      { tier: "production", target: { kind: "zerops" } },
    ]),
    none: told([{ tier: "stage", target: { kind: "zerops" } }]),
    untold: projectProduction.derive({ fact: () => ({ kind: "unknown" }) } as never, {
      orgId: "org",
      appId: "shop",
    }),
    outside: told([{ tier: "production", target: { kind: "outside" } }]),
  };
  // HQ's verdicts on a merge: one adding a cache, one making the database highly available.
  const adds = { setup: { adds: ["cache"], uncarried: [] } };
  const ha = {
    setup: {
      adds: [],
      uncarried: [
        { service: "db", field: "type", from: "single", to: "ha", why: "variant" as const },
      ],
    },
  };
  const surfaces = (app: (typeof reads)[keyof typeof reads], merged?: SetupMerged) => ({
    ...setupCardSays(app, merged),
  });
  const every = [
    ...Object.values(reads).flatMap((app) =>
      Object.values(surfaces(app)).map((words) => words ?? ""),
    ),
  ];
  expect({
    stands: surfaces(reads.stands),
    adds: surfaces(reads.stands, adds),
    ha: surfaces(reads.stands, ha),
    both: surfaces(reads.stands, {
      setup: { adds: ["cache", "queue"], uncarried: ha.setup.uncarried },
    }).card,
    none: surfaces(reads.none, adds),
    untold: surfaces(reads.untold),
    outside: surfaces(reads.outside, adds),

    stage: every.some((words) => /stage/i.test(words)),
    live: workLiveStop("merged", { production: false, reason: "not-production" }),
  }).toEqual({
    stands: {
      card: "In the next release",
      tip: "Adds it to the merged code: Production takes it with its next release",
    },
    adds: {
      card: "Production gets cache with its next release",
      tip: "Adds it to the merged code: Production takes it with its next release",
    },
    ha: {
      card: "In the next release; a release can't make its running db highly available",
      tip: "Adds it to the merged code: Production takes it with its next release",
    },
    both: "Production gets cache and queue with its next release; a release can't make its running db highly available",
    none: {
      card: "Production starts with it when the app is first put live",
      tip: "Adds it to the merged code: Production starts with it when the app is first put live",
    },
    untold: { card: "Merged", tip: "Adds it to the merged code" },
    outside: { card: "Merged", tip: "Adds it to the merged code" },

    stage: false,
    live: false,
  });
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts |   if (setup?.untouched === true) →   if (setup?.untouched === false)
it("MN-SETUP-UNTOUCHED: A merged setup change HQ judged to leave the production tier as it was says on every surface that Production doesn't change where one stands, and nothing of Production where none stands yet, while one HQ did not judge says it goes in the next release; breaks: a change to Stage's setup alone reads that Production takes it with its next release, or that a Production yet to come starts with it", () => {
  const stands = "stands" as const;
  const untouched = { setup: { adds: [], uncarried: [], untouched: true } };
  expect({
    card: setupCardSays(stands, untouched).card,
    none: setupCardSays("none", untouched).card,
    unjudged: setupCardSays(stands, {}).card,
  }).toEqual({
    card: "Production doesn't change",
    none: "Merged",
    unjudged: "In the next release",
  });
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |       ? setupMergedWhere(appProduction, reach === undefined ? undefined : { reach }) →       ? setupMergedWhere(appProduction)
it("MN-SETUP-TIPREACH: A setup change's merge tip says where it goes by HQ's reach of it, as its merged line does: nothing of a Production no release carries setup to; breaks: a Git production's merge tip says Production takes it with its next release", () => {
  expect([
    setupCardSays("stands", { reach: { production: false } }).tip,
    setupCardSays("stands", { reach: { production: true } }).tip,
  ]).toEqual([
    "Adds it to the merged code",
    "Adds it to the merged code: Production takes it with its next release",
  ]);
});

// witness: packages/client-runtime/src/zerops/phaseWords.ts |   if (production !== "stands" || merged?.reach?.production === false) return undefined; →   if (production !== "stands") return undefined;
it("MN-SETUP-REACH: A merged setup change whose Production no release carries setup to (a Git production, as HQ's reach says) promises Production nothing, not even the services HQ's verdict says it adds; breaks: a Git production's card says it gets a cache no release there ever creates", () => {
  const stands = "stands" as const;
  const git = {
    setup: { adds: ["cache"], uncarried: [] },
    reach: { production: false, reason: "not-production" as const },
  };
  expect({
    card: setupCardSays(stands, git).card,
  }).toEqual({ card: "Merged" });
});

const LARK = "lark-project";

/** HQ's one answer on change #7, as each surface that draws it reads it: its stop and its word. */
function readersOf(answer: keyof typeof L, stood?: DraftMark) {
  const row = navigationStandingLiteral(7, "Opening hours", L[answer]);
  const detail = changeDetailLiteral(row);
  const key = changeWorkKey(7);
  const marks =
    stood === undefined
      ? handedMarks({
          rows: [row],
          ended: [detail],
          mate: { id: LARK, name: "Lark", tint: "violet" },
          userId: "lee",
        })
      : { [key]: stood };
  const mark = marks[key];
  const pull = flowChange(detail, "https://hq.example");
  const line = flowStandingLine(pull);
  if (mark === undefined || line === undefined || row.work === undefined)
    throw new Error("no card");
  const { state, title } = row.work;
  if (state !== "making" && state !== "checked") throw new Error("not open");
  const pill = mateBar({
    mateProjectId: LARK,
    tasks: [],
    openWork: [{ task: null, change: 7, title, state, ask: null, mate: LARK, failed: [] }],
    marks,
    asks: new Map(),
    builderWork: [],
    crews: [],
    live: "v0.4.1",
    release: { look: "rest", said: "", opens: { kind: "card" }, waits: null },
  });
  const board = overviewSections({
    changes: [pull],
    marks,
    reader: { userId: "lee", person: () => undefined, clock: (at) => at },
  });
  const group = (one: ReadonlyArray<unknown>, two: ReadonlyArray<unknown>) =>
    one.length === 1 && two.length === 0 ? 1 : one.length === 0 && two.length === 1 ? 2 : 0;
  return {
    card: { stop: mark.stop, word: mark.word },
    stops: {
      token: changeTokenFace(7, row.work, mark).stop,
      pill: group(pill.inProgress ?? [], pill.inReview ?? []),
      board: group(board.inProgress, board.inReview),
    },
    words: {
      board: [...board.inProgress, ...board.inReview][0]?.status.word,
      list: markedLine(line, mark).status.word,
    },
  };
}

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | button: line.button && ("View" as const) → button: line.button
it("MN-MARKEDROW: A change's row in a list offers View and wears busy ink while its card says it goes on by itself, whatever HQ's record alone would ask, and before its card is read it stands as the record says; breaks: the Git browser asks for a review of a change its Mate or the check still works on", () => {
  const pull = flowChange(
    changeDetailLiteral(navigationStandingLiteral(7, "Opening hours", L.rebuildFailedAuthor)),
    "https://hq.example",
  );
  const line = flowStandingLine(pull);
  if (line === undefined) throw new Error("no line");
  const display = { ...now, label: "Lark is fixing it", moving: true };
  const row = markedLine(line, {
    named: {
      source: line.source,
      ink: "busy",
      rung: "busy",
      words: display.label,
      status: { word: display.label, kind: "building", sentence: display.line, display },
    },
    stop: 2,
    now: "said",
    rung: "busy",
    word: "Lark is fixing it",
  });
  expect([line.button, markedLine(line, undefined)]).toEqual(["Review", line]);
  expect([row.button, row.ink, row.status.word]).toEqual(["View", "busy", "Lark is fixing it"]);
});

// witness: packages/client-runtime/src/zerops/mateBar.ts |   return told !== undefined && (mark?.stop === 1 || mark?.stop === 2) ? mark.stop : told; →   return told;
it("MN-ONESTOP: One answer of HQ's on an open change stands at one stop and says one word wherever it is drawn, its card's: its token, its pill's group, its Board row and its row in a list, a crew's run in an accepted change included, which every one of them stands a Draft; breaks: a change stands In review in the pill or on the Board while its card says a crew is changing it, or its row says a step its card does not", () => {
  const crew: DraftMark = {
    title: "Opening hours",
    stop: 1,
    now: "said",
    tone: "busy",
    rung: "busy",
    waits: false,
    word: "Night shift is working on it",
    named: {
      source: L.mergeWaitsChecks.said,
      ink: "busy",
      rung: "busy",
      words: "Working",
      status: { word: "Night shift is working on it", kind: "building", sentence: "Working" },
    },
  };
  const cases = [
    readersOf("working"),
    readersOf("mergeWaitsChecks"),
    readersOf("conflictReader"),
    readersOf("rebuildFailedReader"),
    readersOf("mergeWaitsChecks", crew),
  ];
  expect(cases.map(({ stops, words }) => ({ stops, words }))).toEqual(
    cases.map(({ card: { stop, word } }) => ({
      stops: { token: stop, pill: stop, board: stop },
      words: { board: word, list: word },
    })),
  );
  expect(new Set(cases.map(({ card }) => card.word)).size, "each its own word").toBe(cases.length);
});
