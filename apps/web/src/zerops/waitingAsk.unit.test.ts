import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { waitingAskOf } from "./waitingAsk";

const activity = (
  kind: string,
  turnId: string,
  createdAt: string,
  payload: object,
): OrchestrationThreadActivity =>
  ({
    id: `${kind}:${createdAt}`,
    kind,
    turnId,
    createdAt,
    payload,
    tone: "info",
    summary: "",
  }) as never;
const origin = activity("origin.requested", "r1", "2026-01-01T08:00:00.000Z", {
  requestId: "origin",
  state: "open",
});
const answered = activity("vault.requested", "r1", "2026-01-01T07:00:00.000Z", {
  requestId: "vault",
  state: "saved",
});
const question = (turnId: string) =>
  activity("user-input.requested", turnId, "2026-01-01T09:00:00.000Z", {
    requestId: "question",
    questions: [{ id: "q", header: "Region", question: "Which region?", options: [] }],
  });

// witness: apps/web/src/zerops/waitingAsk.ts |     latestTurnId !== null && turnOf.get(ask.requestId) === latestTurnId →     latestTurnId === null
it("CDS-WAITINGASK: A row opens to the ask its words name, the one of the run at work first, else a card left open before an older question, and nothing once all are answered; breaks: the press opens a second Answer that sends an ordinary message", () => {
  expect(waitingAskOf([answered, origin, question("r1")], "r3")).toEqual({
    kind: "origin",
    requestId: "origin",
  });
  expect(waitingAskOf([origin, question("r2")], "r2")).toMatchObject({
    kind: "question",
    requestId: "question",
  });
  expect(waitingAskOf([answered], "r1")).toBeNull();
});
