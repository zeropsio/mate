import { MessageId, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { TimelineEntry } from "../../session-logic";
import { changeAnchor, rowCardAnchors } from "./conversationCards.logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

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
    pullRequest: { repository: "shop", number: 8 },
  },
};

// witness: apps/web/src/components/chat/conversationCards.logic.ts |     case "message": →     case "record":
it("CS13: A turn's change card is anchored to the row that draws it, the answer under whose words it stands, so a row of the Needs you list goes to that row and finds the card in it; breaks: the list goes to the turn's work line above a long answer, the card stays under the composer and never rings", () => {
  const rows = deriveMessagesTimelineRows({
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries: [
      said("ask-filter", "10:00", "user", "Hide the sold-out products from the shop."),
      opened,
      said("answer-filter", "10:05", "assistant", "The shop lists only what is in stock now."),
    ],
  });
  const holding = rows.filter((row) => rowCardAnchors(row).includes(changeAnchor("shop", 8)));
  expect(holding.map((row) => row.id)).toEqual(["answer-filter"]);
});
