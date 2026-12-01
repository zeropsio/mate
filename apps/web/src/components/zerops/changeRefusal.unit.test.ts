import { expect, it } from "vite-plus/test";
import { RequestId, TurnId } from "@t3tools/contracts";
import {
  settledAsksConversation,
  unresolvedChangeConversation,
} from "../../design/conversation.fixtures";
import { deriveMessagesTimelineRows } from "../chat/MessagesTimeline.logic";
import { fixRequestPrompt } from "../../zerops/fixRequest";
import { setupFailureEvidence } from "../../design/mate-notice.fixtures";
import { setupFailedNotice } from "../chat/conversationNotices";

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

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | const inCard = (ask: (typeof asks)[number]) => answer !== null && ask.settled; → const inCard = (ask: (typeof asks)[number]) => ask.settled;
it("MN293: What became of an ask a Mate made in a turn (where its code lives, connecting a repository to GitHub, a vault value, where to start, work for the Board) stands in its answer's card, in the order asked, once it is settled; while it waits for the person, or where the turn has no answer, it stands as its own row under the turn; breaks: a settled ask floats as an orphan line under the answer card, an open ask loses its box, a turn without an answer loses its asks, or the records stand out of the order asked", () => {
  const timeline = settledAsksConversation.props.timeline.timeline;
  const turnId = TurnId.make("keep-shop-code");
  const at = "2026-11-20T09:22:00.000Z";
  const unanswered = timeline.timelineEntries.filter(
    (entry) => entry.kind !== "message" || entry.message.role !== "assistant",
  );
  type Asks = Partial<Parameters<typeof deriveMessagesTimelineRows>[0]>;
  const kinds: ReadonlyArray<readonly [string, (settled: boolean) => Asks]> = [
    [
      "origin-request",
      (settled) => ({
        originAsks: [
          { requestId: "origin", requestIds: ["origin"], turnId, createdAt: at, settled },
        ],
      }),
    ],
    [
      "mirror-request",
      (settled) => ({ mirrorAsks: [{ requestId: "mirror", turnId, createdAt: at, settled }] }),
    ],
    [
      "vault-request",
      (settled) => ({
        vaultAsks: (timeline.vaultAsks ?? []).map((place) => ({ ...place, settled })),
      }),
    ],
    [
      "start-request",
      (settled) => ({
        startAsks: [
          {
            requestId: RequestId.make("start"),
            start: { id: "start", repo: "shop", candidates: [] },
            state: settled ? "answered" : "open",
            turnId,
            createdAt: at,
            settled,
          },
        ],
      }),
    ],
    [
      "board-request",
      (settled) => ({ boardAsks: [{ requestId: "board", turnId, createdAt: at, settled }] }),
    ],
  ];
  const stands = (kind: string, asks: Asks, answered: boolean) => {
    const rows = deriveMessagesTimelineRows({
      timelineEntries: answered ? timeline.timelineEntries : unanswered,
      isWorking: false,
      activeTurnStartedAt: null,
      mate: { name: "Nova", projectId: "design-nova" },
      ...asks,
    });
    const inCard = rows.some(
      (row) => row.kind === "message" && (row.records ?? []).some((ask) => ask.kind === kind),
    );
    const own = rows.some((row) => row.kind === kind);
    return inCard && !own ? "card" : own && !inCard ? "row" : "lost";
  };
  expect(
    kinds.map(([kind, asks]) => [
      kind,
      stands(kind, asks(true), true),
      stands(kind, asks(false), true),
      stands(kind, asks(true), false),
    ]),
  ).toEqual(kinds.map(([kind]) => [kind, "card", "row", "row"]));
  // The key state's three settled asks, in the order the Mate asked them.
  const records = deriveMessagesTimelineRows({
    timelineEntries: timeline.timelineEntries,
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Nova", projectId: "design-nova" },
    ...(timeline.originAsks === undefined ? {} : { originAsks: timeline.originAsks }),
    ...(timeline.vaultAsks === undefined ? {} : { vaultAsks: timeline.vaultAsks }),
    ...(timeline.boardAsks === undefined ? {} : { boardAsks: timeline.boardAsks }),
  }).flatMap((row) => (row.kind === "message" ? (row.records ?? []) : []));
  expect(records.map((record) => record.kind)).toEqual([
    "origin-request",
    "vault-request",
    "board-request",
  ]);
});
