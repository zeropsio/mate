import { expect, it } from "vite-plus/test";
import { RequestId, TurnId } from "@t3tools/contracts";
import {
  limitedChangeConversation,
  refusedChangeConversation,
  settledAsksConversation,
  unresolvedChangeConversation,
} from "../../design/conversation.fixtures";
import { deriveMessagesTimelineRows } from "../chat/MessagesTimeline.logic";
import { turnRunCards } from "~/components/chat/__fixtures__/runCards";
import { fixRequestPrompt } from "../../zerops/fixRequest";
import { setupFailureEvidence } from "../../design/mate-notice.fixtures";
import { setupFailedNotice } from "../chat/conversationNotices";

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | if (op.changeRefused != null) break; → if (op.changeRefused !== undefined) break;
it("MN357: Failed handovers without an active refusal stay visible in the conversation's work", () => {
  const { timelineEntries } = refusedChangeConversation.props.timeline.timeline;
  const input = {
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Nova", projectId: "design-nova" },
  };
  const rows = deriveMessagesTimelineRows({ runCards: {}, ...input, timelineEntries });
  const failed = rows.flatMap((row) =>
    row.kind === "record"
      ? row.items.flatMap((item) =>
          item.kind === "operation" && item.operation.phase === "failed"
            ? [item.operation.key]
            : [],
        )
      : [],
  );
  expect(failed).toEqual(["op:refused-service", "op:refused-branch", "op:failed-no-error"]);
  expect(rows.some((row) => row.kind === "event" && row.event.type === "failed")).toBe(false);

  const loose = timelineEntries.flatMap((entry) =>
    entry.kind === "operation" && entry.operation.key === "op:failed-no-error"
      ? [{ ...entry, operation: { ...entry.operation, turnId: null } }]
      : [],
  );
  const looseRows = deriveMessagesTimelineRows({ runCards: {}, ...input, timelineEntries: loose });
  expect(looseRows.filter((row) => row.kind === "operation")).toMatchObject([
    { kind: "operation", operation: { key: "op:failed-no-error", phase: "failed" } },
  ]);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | ask: "Find out why, fix it, and try again.", → ask: refusal.error,
it("MN265: A draft repair press prefills the summary and action without copying the tool's diagnostic into the composer", () => {
  const timeline = unresolvedChangeConversation.props.timeline.timeline;
  const rows = deriveMessagesTimelineRows({
    runCards: {},
    timelineEntries: timeline.timelineEntries,
    isWorking: timeline.isWorking,
    activeTurnStartedAt: timeline.activeTurnStartedAt,
    mate: { name: "Nova", projectId: "design-nova" },
  });
  const refusals = rows.flatMap((row) =>
    row.kind === "event" && row.event.type === "failed" && row.event.changeRefusal !== undefined
      ? [row.event.changeRefusal]
      : [],
  );
  expect(refusals.length).toBeGreaterThan(0);
  for (const refusal of refusals) {
    expect(refusal.fix).not.toBeNull();
    const prompt = fixRequestPrompt(refusal.fix!.problem, new Date(0));
    expect(prompt).toContain(refusal.cause.replace(/\.$/u, ""));
    expect(prompt).not.toContain(refusal.error);
  }
});

// witness: apps/web/src/components/chat/conversationNotices.tsx | if (input.working) return notice; → if (!input.working) return notice;
it("MN267: A setup failure offers a repair only while its conversation is at rest", () => {
  const working = setupFailedNotice({ ...setupFailureEvidence, working: true });
  const resting = setupFailedNotice({ ...setupFailureEvidence, working: false });
  expect(working.action).toBeUndefined();
  expect(resting.action?.onAction).toBe(setupFailureEvidence.onHandOver);
  expect(working.id).toBe(resting.id);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | .findLast((row) => row !== null); → .find((row) => row !== null);
it('MN291: A turn that failed to prepare a draft more than once tells its last refusal, once; breaks: the same "Draft needs attention" line repeats under the answer for every try', () => {
  const timeline = unresolvedChangeConversation.props.timeline.timeline;
  const rows = deriveMessagesTimelineRows({
    runCards: {},
    timelineEntries: timeline.timelineEntries,
    isWorking: timeline.isWorking,
    activeTurnStartedAt: timeline.activeTurnStartedAt,
    mate: { name: "Nova", projectId: "design-nova" },
  });
  const errors = rows.flatMap((row) =>
    row.kind === "event" && row.event.type === "failed" && row.event.changeRefusal !== undefined
      ? [row.event.changeRefusal.error]
      : [],
  );
  expect(errors).toEqual(['No working copy was found for branch "hide-sold-out-products".']);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | drafts.takenAt > Date.parse(returnedAt ?? entry.createdAt) || → false ||
it("MN379: A later ready draft or the end of the named work retires its repair line", () => {
  const { timeline } = unresolvedChangeConversation.props.timeline;
  type Entry = (typeof timeline.timelineEntries)[number];
  const refusal = timeline.timelineEntries.findLast(
    (entry): entry is Extract<Entry, { kind: "operation" }> =>
      entry.kind === "operation" && entry.operation.changeRefused != null,
  )!;
  const createdAt = "2026-11-20T09:18:00.000Z";
  const work = { appId: "design-shop", number: 7 };
  const named = {
    ...refusal,
    operation: {
      ...refusal.operation,
      changeRefused: { ...refusal.operation.changeRefused!, work },
    },
  };
  const notice = (extra: Entry) =>
    deriveMessagesTimelineRows({
      runCards: {},
      timelineEntries: [
        ...timeline.timelineEntries.flatMap((entry) =>
          entry === refusal
            ? [named]
            : entry.kind === "operation" && entry.operation.changeRefused != null
              ? []
              : [entry],
        ),
        extra,
      ],
      isWorking: false,
      activeTurnStartedAt: null,
    }).some(
      (row) =>
        row.kind === "event" &&
        row.event.type === "failed" &&
        row.event.words === "Draft needs attention",
    );
  const description = (state: "working" | "ready"): Entry => ({
    id: "describe-draft",
    kind: "generic-call",
    createdAt,
    entry: {
      id: "describe-draft",
      createdAt,
      label: "zerops_workflow",
      tone: "tool",
      toolInput: { action: "describe-change", handover: true },
      toolLifecycleStatus: "completed",
      detail: JSON.stringify({
        described: true,
        pullRequest: 8,
        pullRequestUrl: "https://hq.example.test/changes/design-shop/8",
        labels: [`draft ${state}`],
      }),
    },
  });
  const dropped = (number: number): Entry => ({
    id: "work-ended",
    kind: "change-notice",
    createdAt,
    event: {
      key: "work-ended",
      at: createdAt,
      phraseKey: "dropped",
      changeRef: { ...work, number, title: "Keep the showing hours current" },
    },
  });
  expect(notice(description("working"))).toBe(true);
  expect(notice(description("ready"))).toBe(false);
  expect(notice(dropped(9))).toBe(true);
  expect(notice(dropped(7))).toBe(false);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | for (const ask of asks) rows.push(ask); → for (const ask of asks) if (answer === null) rows.push(ask);
it("MN293: An ask a Mate made in a turn (where its code lives, connecting a repository to GitHub, a vault value, where to start, work for the Board) stands as its own row under the turn's answer, in the order asked, open or settled, and under the turn where it has no answer; breaks: an answered ask moves into the answer's card, a turn loses its asks, or the asks stand out of the order asked", () => {
  const timeline = settledAsksConversation.props.timeline.timeline;
  const turnId = TurnId.make("keep-shop-code");
  const at = "2026-11-20T09:22:00.000Z";
  const unanswered = timeline.timelineEntries.filter(
    (entry) => entry.kind !== "message" || entry.message.role !== "assistant",
  );
  type Asks = Partial<Parameters<typeof deriveMessagesTimelineRows>[0]>;
  const kinds: ReadonlyArray<readonly [string, Asks]> = [
    [
      "origin-request",
      { originAsks: [{ requestId: "origin", requestIds: ["origin"], turnId, createdAt: at }] },
    ],
    ["mirror-request", { mirrorAsks: [{ requestId: "mirror", turnId, createdAt: at }] }],
    ["vault-request", {}],
    [
      "start-request",
      {
        startAsks: [
          {
            requestId: RequestId.make("start"),
            start: { id: "start", repo: "shop", candidates: [] },
            state: "answered",
            turnId,
            createdAt: at,
          },
        ],
      },
    ],
    [
      "board-request",
      { boardAsks: [{ requestId: "board", turnId, createdAt: at, taskId: null, put: [] }] },
    ],
  ];
  const stands = (kind: string, asks: Asks, answered: boolean) => {
    const entries = answered ? timeline.timelineEntries : unanswered;
    const rows = deriveMessagesTimelineRows({
      timelineEntries: entries,
      isWorking: false,
      activeTurnStartedAt: null,
      mate: { name: "Nova", projectId: "design-nova" },
      runCards: turnRunCards(entries),
      ...asks,
    });
    const own = rows.findIndex((row) => row.kind === kind);
    const answer = rows.findIndex(
      (row) => row.kind === "message" && row.message.role === "assistant",
    );
    return own === -1 ? "lost" : own > answer ? "under" : "above";
  };
  expect(
    kinds.map(([kind, asks]) => [kind, stands(kind, asks, true), stands(kind, asks, false)]),
  ).toEqual(kinds.map(([kind]) => [kind, "under", "under"]));
  // The key state's three asks, in the order the Mate asked them.
  const asked = deriveMessagesTimelineRows({
    runCards: turnRunCards(timeline.timelineEntries),
    timelineEntries: timeline.timelineEntries,
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Nova", projectId: "design-nova" },
    ...(timeline.originAsks === undefined ? {} : { originAsks: timeline.originAsks }),
    ...(timeline.boardAsks === undefined ? {} : { boardAsks: timeline.boardAsks }),
  }).flatMap((row) => (row.kind.endsWith("-request") ? [row.kind] : []));
  expect(asked).toEqual(["origin-request", "vault-request", "board-request"]);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |   if (press === null && drafts.endedAt > Date.parse(returnedAt ?? entry.createdAt)) return null; →   if (press === null && drafts.endedAt > Infinity) return null;
it("MN480: The notice that HQ's open limit is reached stands until one of the Mate's changes merges or is dropped after it, and a change that ended before it lifts nothing; breaks: the conversation still tells the person to make room after they merged one", () => {
  const { timelineEntries } = limitedChangeConversation.props.timeline.timeline;
  const input = {
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Nova", projectId: "design-nova" },
  };
  const limitNotices = (entries: typeof timelineEntries) =>
    deriveMessagesTimelineRows({ runCards: {}, ...input, timelineEntries: entries }).filter(
      (row) => row.kind === "event" && row.event.type === "failed",
    ).length;
  const ended = (at: string): (typeof timelineEntries)[number] => ({
    kind: "change-notice",
    id: `ended:${at}`,
    createdAt: at,
    event: {
      phraseKey: "merged",
      key: `ended:${at}`,
      at,
      changeRef: { appId: "app-1", number: 3, title: "Work 3" },
    },
  });
  expect(limitNotices(timelineEntries)).toBe(1);
  expect(limitNotices([ended("2026-11-20T09:00:00.000Z"), ...timelineEntries])).toBe(1);
  expect(limitNotices([...timelineEntries, ended("2026-11-20T10:00:00.000Z")])).toBe(0);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |     if (refusal != null && !atWork) rows.push(refusal); →     if (refusal != null) rows.push(refusal);
it("MN553: A refused Draft call is told only once its run stops working: nothing while the Mate still works on it, the notice once the run ends with no later Draft ready, nothing once one is; breaks: the conversation says the Draft needs attention while the Mate is fixing it", () => {
  const { timelineEntries } = unresolvedChangeConversation.props.timeline.timeline;
  const startedAt = timelineEntries.find((entry) => entry.kind === "message")!.createdAt;
  const at = "2026-11-20T09:30:00.000Z";
  const ready: (typeof timelineEntries)[number] = {
    id: "describe-draft",
    kind: "generic-call",
    createdAt: at,
    entry: {
      id: "describe-draft",
      createdAt: at,
      label: "zerops_workflow",
      tone: "tool",
      toolInput: { action: "describe-change", handover: true },
      toolLifecycleStatus: "completed",
      detail: JSON.stringify({
        described: true,
        pullRequest: 8,
        pullRequestUrl: "https://hq.example.test/changes/design-shop/8",
        labels: ["draft ready"],
      }),
    },
  };
  const notices = (working: boolean, after: typeof timelineEntries = []) =>
    deriveMessagesTimelineRows({
      runCards: turnRunCards([...timelineEntries, ...after], working),
      timelineEntries: [...timelineEntries, ...after],
      isWorking: working,
      activeTurnStartedAt: working ? startedAt : null,
      mate: { name: "Nova", projectId: "design-nova" },
    }).filter(
      (row) =>
        row.kind === "event" &&
        row.event.type === "failed" &&
        row.event.changeRefusal !== undefined,
    ).length;
  expect(notices(true)).toBe(0);
  expect(notices(false)).toBe(1);
  expect(notices(false, [ready])).toBe(0);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |       (turnId != null && drafts.takenTurns.has(turnId)) || →       false ||
it('MN-READYTURN: A Draft refusal is settled for good once a Draft became ready in the same turn, before the refusal or after it, whatever address the ready answer names; breaks: "Draft needs attention" stands under a reply that says the Draft is ready', () => {
  const { timeline } = unresolvedChangeConversation.props.timeline;
  type Entry = (typeof timeline.timelineEntries)[number];
  const refusal = timeline.timelineEntries.findLast(
    (entry): entry is Extract<Entry, { kind: "operation" }> =>
      entry.kind === "operation" && entry.operation.changeRefused != null,
  )!;
  const turnId = refusal.operation.turnId!;
  const before = new Date(Date.parse(refusal.createdAt) - 60_000).toISOString();
  const ready = (turn: string): Entry => ({
    id: "describe-ready",
    kind: "generic-call",
    createdAt: before,
    entry: {
      id: "describe-ready",
      createdAt: before,
      turnId: TurnId.make(turn),
      label: "zerops_workflow",
      tone: "tool",
      toolInput: { action: "describe-change", handover: true },
      toolLifecycleStatus: "completed",
      // An answer zcp wrote before changes were numbered per application: its address names the repository too.
      detail: JSON.stringify({
        described: true,
        pullRequest: 3,
        pullRequestUrl: "https://hq.example.test/changes/design-shop/shop/3",
        labels: ["draft ready"],
      }),
    },
  });
  const notice = (extra: Entry) =>
    deriveMessagesTimelineRows({
      runCards: {},
      timelineEntries: [
        ...timeline.timelineEntries.filter(
          (entry) =>
            entry === refusal ||
            entry.kind !== "operation" ||
            entry.operation.changeRefused == null,
        ),
        extra,
      ],
      isWorking: false,
      activeTurnStartedAt: null,
    }).some(
      (row) =>
        row.kind === "event" &&
        row.event.type === "failed" &&
        row.event.words === "Draft needs attention",
    );
  expect(notice(ready("another-turn"))).toBe(true);
  expect(notice(ready(turnId))).toBe(false);
});
