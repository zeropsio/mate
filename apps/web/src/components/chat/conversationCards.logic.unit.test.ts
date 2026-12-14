import { MessageId, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import { changeAnchor, rowCardAnchors } from "./conversationCards.logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import { turnRunCards } from "./__fixtures__/runCards";

const at = (time: string) => `2026-03-02T${time}:00.000Z`;
const turnId = TurnId.make("turn-filter");

const said = (
  id: string,
  time: string,
  role: "user" | "assistant",
  text: string,
): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role,
    text,
    turnId: role === "user" ? null : turnId,
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
  },
});

/** The Draft the turn opened: a deploy that left change #8 of the shop's repository. */
const opened: TimelineEntry = {
  id: "open-draft",
  kind: "operation",
  createdAt: at("10:03"),
  operation: {
    key: "op:open-draft",
    kind: "deploy",
    phase: "done",
    anchorAt: at("10:03"),
    anchorActivityId: "activity-open-draft",
    settledAt: at("10:03"),
    turnId,
    subject: "stage",
    kicker: "Deploy · stage",
    voice: "Deploying to stage",
    voiceSource: "mate",
    statusWord: "Deployed",
    steps: [],
    links: [],
    callIds: ["call-open-draft"],
    target: { hostname: "stage" },
    hasResult: true,
    pullRequest: { number: 8 },
  },
};

// witness: apps/web/src/components/chat/conversationCards.logic.ts |     case "message": →     case "record":
it("CS13: A turn's change card is anchored to the row that draws it, the answer under whose words it stands, so a row of the Needs you list goes to that row and finds the card in it; breaks: the list goes to the turn's work line above a long answer, the card stays under the composer and never rings", () => {
  const timelineEntries = [
    said("ask-filter", "10:00", "user", "Hide the sold-out products from the shop."),
    opened,
    said("answer-filter", "10:05", "assistant", "The shop lists only what is in stock now."),
  ];
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries),
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
  });
  const holding = rows.filter((row) => rowCardAnchors(row).includes(changeAnchor(8)));
  expect(holding.map((row) => row.id)).toEqual(["answer-filter"]);
});

// witness: apps/web/src/components/chat/conversationCards.logic.ts |         : heads(row.outcome).map(changeAnchor); →         : [];
it("CS-ONEDRAFT-HEADROW: Under One draft, a Draft whose reply head decides is claimed by the turn's record row, whose line draws that head, and no longer by its answer, which drops the card; a Draft its head does not decide stays with the answer; breaks: pressing the Draft's number lands at the answer's foot, where nothing is drawn, and Try and Accept stay out of view", () => {
  const timelineEntries = [
    said("ask-filter", "10:00", "user", "Hide the sold-out products from the shop."),
    opened,
    said("answer-filter", "10:05", "assistant", "The shop lists only what is in stock now."),
  ];
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries),
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
  });
  const holding = (
    heads: (outcome: {
      readonly cards?: ReadonlyArray<{ number: number }>;
    }) => ReadonlyArray<number>,
  ) =>
    rows
      .filter((row) => rowCardAnchors(row, heads).includes(changeAnchor(8)))
      .map((row) => row.kind);
  expect(holding(() => [8])).toEqual(["record"]);
  expect(holding(() => [])).toEqual(["message"]);
});

/** The Mate offered a release mid-run, then went on working: an offer, nothing waits on it. */
const { pullRequest: _changeOpened, ...anOperation } = opened.operation;
const offered: TimelineEntry = {
  id: "offer-release",
  kind: "operation",
  createdAt: at("10:03"),
  operation: {
    ...anOperation,
    key: "op:offer-release",
    kind: "proposal",
    anchorAt: at("10:03"),
    anchorActivityId: "activity-offer-release",
    callIds: ["call-offer-release"],
    subject: "production",
    kicker: "Propose · production",
    voice: "Offering the release",
    statusWord: "Proposed",
    proposal: {
      id: "offer-v0.1.1",
      kind: "release.offer",
      summary: "Release v0.1.1 to production",
      params: { head: "4f".repeat(20), suggestion: "v0.1.1" },
    },
  },
};

const offerRows = (isWorking: boolean) => {
  const timelineEntries = [
    said("ask-offer", "10:00", "user", "Put the new opening hours live."),
    offered,
    ...(isWorking
      ? []
      : [said("answer-offer", "10:05", "assistant", "Release v0.1.1 is ready for you.")]),
  ];
  return deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries, isWorking),
    isWorking,
    activeTurnStartedAt: isWorking ? at("10:00") : null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
  }).flatMap((row) => rowCardAnchors(row));
};

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |         atWork && →         !atWork &&
it("CS33: A release the Mate offers mid-run stands in the conversation only once that run stops working, under its answer; breaks: the release card stands under a run still working, as if the Mate were done", () => {
  expect(offerRows(true)).not.toContain("offer-v0.1.1");
  expect(offerRows(false)).toContain("offer-v0.1.1");
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts |       const name = input.runCards[turn.turnId ?? ""]?.agent; →       const name = input.runCards[turn.turnId ?? ""]?.openerMessageId;
it("CS-RUNAGENT: A turn's line names the agent its run's card names (`EngineRunCard.agent`), and a turn whose card names none says none; breaks: after a reload a turn written on Grok reads only its time, and after Load earlier turns the same turn reads on Grok", () => {
  const inTurn = (id: string, time: string, turn: string, text: string): TimelineEntry => {
    const entry = said(id, time, "assistant", text);
    return entry.kind === "message"
      ? { ...entry, message: { ...entry.message, turnId: TurnId.make(turn) } }
      : entry;
  };
  const timelineEntries = [
    said("ask-1", "10:00", "user", "Add a footer."),
    inTurn("answer-1", "10:01", "turn-1", "The footer is in."),
    said("ask-2", "10:02", "user", "Make it darker."),
    inTurn("answer-2", "10:03", "turn-2", "It is darker now."),
  ];
  const cards = turnRunCards(timelineEntries);
  const agents = deriveMessagesTimelineRows({
    runCards: { ...cards, "turn-2": { ...cards["turn-2"]!, agent: "Grok" } },
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
  }).flatMap((row) => ("agent" in row && row.agent !== undefined ? [row.agent] : []));
  expect(agents).toEqual(["Grok"]);
});
