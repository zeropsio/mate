import {
  MIRROR_ASK_ACTIVITY_KIND,
  type MirrorAskActivityPayload,
  VAULT_ASK_ACTIVITY_KIND,
  type VaultAskActivityPayload,
} from "@t3tools/client-runtime/data";
import { EventId, type OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { vaultAskAnchor } from "../zerops/vault/vaultRequest.logic";
import { openVaultAsks, waitingPointer } from "./waitingPointer.logic";

const asked = (
  kind: string,
  payload: VaultAskActivityPayload | MirrorAskActivityPayload,
  createdAt: string,
): OrchestrationThreadActivity => ({
  id: EventId.make(`${payload.requestId}#asked`),
  tone: "info",
  kind,
  summary: "Asked",
  payload,
  turnId: TurnId.make("run-1"),
  createdAt,
});

const vaultAsk = (
  requestId: string,
  key: string,
  state: VaultAskActivityPayload["state"],
  createdAt: string,
): OrchestrationThreadActivity =>
  asked(
    VAULT_ASK_ACTIVITY_KIND,
    {
      requestId,
      key,
      label: null,
      scope: { kind: "shared" },
      sensitive: true,
      reason: null,
      state,
      answer: null,
    },
    createdAt,
  );

const shared = (key: string) => vaultAskAnchor({ key, scope: { kind: "shared" } });

// witness: apps/web/src/components/chat/waitingPointer.logic.ts | const stillOpen = (state: string): boolean => state === "open"; → const stillOpen = (state: string): boolean => state !== "closed";
it("CS-POINTERLISTS: The pointer lists only the vault values this conversation still waits on, top to bottom as its cards stand, one in turns not read yet first; never a value already saved, nor any other ask; breaks: the pointer leads to a value the person saved, or to a card that asks no value", () => {
  const asks = openVaultAsks([
    vaultAsk("request-saved", "STRIPE_KEY", "saved", "2026-12-14T08:00:00.000Z"),
    vaultAsk("request-late", "SMTP_PASSWORD", "open", "2026-12-14T08:40:00.000Z"),
    asked(
      MIRROR_ASK_ACTIVITY_KIND,
      {
        requestId: "request-mirror",
        repo: "shop-api",
        reason: null,
        state: "open",
        answer: null,
      },
      "2026-12-14T08:20:00.000Z",
    ),
    vaultAsk("request-unread", "TEST_PASSWORD", "open", "2026-12-14T08:30:00.000Z"),
  ]);
  const cards = waitingPointer({
    asks,
    drawn: [{ anchor: shared("STRIPE_KEY") }, { anchor: shared("SMTP_PASSWORD") }],
  });
  expect(cards.map(({ key, title }) => ({ key, title }))).toEqual([
    { key: "request-unread", title: "Add TEST_PASSWORD" },
    { key: "request-late", title: "Add SMTP_PASSWORD" },
  ]);
});
