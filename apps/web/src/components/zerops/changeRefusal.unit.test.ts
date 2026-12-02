import { expect, it } from "vite-plus/test";
import { RequestId, TurnId } from "@t3tools/contracts";
import {
  refusedChangeConversation,
  settledAsksConversation,
  unresolvedChangeConversation,
} from "../../design/conversation.fixtures";
import { deriveMessagesTimelineRows } from "../chat/MessagesTimeline.logic";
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
  const rows = deriveMessagesTimelineRows({ ...input, timelineEntries });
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
  const looseRows = deriveMessagesTimelineRows({ ...input, timelineEntries: loose });
  expect(looseRows.filter((row) => row.kind === "operation")).toMatchObject([
    { kind: "operation", operation: { key: "op:failed-no-error", phase: "failed" } },
  ]);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | ask: "Find out why, fix it, and try again.", → ask: refusal.error,
it("MN265: A draft repair press prefills the summary and action without copying the tool's diagnostic into the composer", () => {
  const timeline = unresolvedChangeConversation.props.timeline.timeline;
  const rows = deriveMessagesTimelineRows({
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
    ["board-request", { boardAsks: [{ requestId: "board", turnId, createdAt: at, taskId: null }] }],
  ];
  const stands = (kind: string, asks: Asks, answered: boolean) => {
    const rows = deriveMessagesTimelineRows({
      timelineEntries: answered ? timeline.timelineEntries : unanswered,
      isWorking: false,
      activeTurnStartedAt: null,
      mate: { name: "Nova", projectId: "design-nova" },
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
    timelineEntries: timeline.timelineEntries,
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Nova", projectId: "design-nova" },
    ...(timeline.originAsks === undefined ? {} : { originAsks: timeline.originAsks }),
    ...(timeline.boardAsks === undefined ? {} : { boardAsks: timeline.boardAsks }),
  }).flatMap((row) => (row.kind.endsWith("-request") ? [row.kind] : []));
  expect(asked).toEqual(["origin-request", "vault-request", "board-request"]);
});
