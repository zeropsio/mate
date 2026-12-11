import { MessageId, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import { changeAnchor, rowCardAnchors } from "./conversationCards.logic";
import { agentSwitchTurns, deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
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

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | const first = starts.find((turn) => turn.at >= from && turn.at < until); → const first = starts.find((turn) => turn.at < until);
it("CS-SWITCHLINE: An agent switch is named on the first turn that began after it and before the next switch, so a pick changed again before sending, or never sent, names no turn; breaks: the turn at 10:02 reads as written on Claude Code, a pick the person changed before sending", () => {
  const named = agentSwitchTurns(
    [
      { id: "to-claude", createdAt: at("10:00") },
      { id: "to-opencode", createdAt: at("10:01") },
      { id: "to-codex", createdAt: at("10:05") },
    ],
    [
      { key: "before", startedAt: at("09:30") },
      { key: "after", startedAt: at("10:02") },
      { key: "later", startedAt: at("10:03") },
    ],
  );
  expect([...named]).toEqual([["after", "to-opencode"]]);
});
