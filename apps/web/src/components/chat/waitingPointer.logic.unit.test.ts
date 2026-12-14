import {
  VAULT_ASK_ACTIVITY_KIND,
  type NeedsYouItem,
  type VaultAskActivityPayload,
} from "@t3tools/client-runtime/data";
import { EventId, type OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { changeAnchor } from "./conversationCards.logic";
import { openCardAsks, waitingPointer } from "./waitingPointer.logic";

const vaultAsk = (
  requestId: string,
  key: string,
  state: VaultAskActivityPayload["state"],
  createdAt: string,
): OrchestrationThreadActivity => {
  const payload: VaultAskActivityPayload = {
    requestId,
    key,
    label: null,
    scope: { kind: "shared" },
    sensitive: true,
    reason: null,
    state,
    answer: null,
  };
  return {
    id: EventId.make(`${requestId}#vault`),
    tone: "info",
    kind: VAULT_ASK_ACTIVITY_KIND,
    summary: "Secret requested",
    payload,
    turnId: TurnId.make("run-1"),
    createdAt,
  };
};

/** A Draft of the shop's application that waits on the reader's Accept. */
const draft = (number: number, title: string): NeedsYouItem => ({
  kind: "work",
  appId: "app-shop",
  projectId: "p-moss",
  sourceKey: `c:${String(number)}`,
  ask: { kind: "accept", since: "2026-12-14T09:00:00.000Z" },
  title,
});

// witness: apps/web/src/components/chat/waitingPointer.logic.ts | const stillOpen = (state: string): boolean => state === "open"; → const stillOpen = (state: string): boolean => state !== "closed";
it("CS-POINTERLISTS: The pointer lists the cards here that wait on the reader, top to bottom: an open value ask, even in turns not read yet, then the Drafts whose cards this conversation draws; never a value already saved nor a Draft whose card stands in another conversation; breaks: the pointer leads to a value the person saved, or to a card this conversation does not hold", () => {
  const asks = openCardAsks(
    [
      vaultAsk("request-saved", "STRIPE_KEY", "saved", "2026-12-14T08:00:00.000Z"),
      vaultAsk("request-open", "TEST_PASSWORD", "open", "2026-12-14T08:30:00.000Z"),
    ],
    "Moss",
  );
  const cards = waitingPointer({
    asks,
    needs: [draft(9, "Checkout shows the delivery date"), draft(4, "Order history")],
    drawn: [{ anchor: "request-other" }, { anchor: changeAnchor(9) }],
  });
  expect(cards.map(({ key, title }) => ({ key, title }))).toEqual([
    { key: "request-open", title: "Add TEST_PASSWORD" },
    { key: "c:9", title: "Checkout shows the delivery date" },
  ]);
});
