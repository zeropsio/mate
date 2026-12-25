import {
  MIRROR_ASK_ACTIVITY_KIND,
  type MirrorAskActivityPayload,
  VAULT_ASK_ACTIVITY_KIND,
  type VaultAskActivityPayload,
} from "@t3tools/client-runtime/data";
import { EventId, type OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { vaultAskAnchor, vaultAskTitle } from "../zerops/vault/vaultRequest.logic";
import { openVaultAsks, pointerStands, pointerWay, waitingPointer } from "./waitingPointer.logic";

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
    drawn: [
      { anchor: shared("STRIPE_KEY"), row: "row-1" },
      { anchor: shared("SMTP_PASSWORD"), row: "row-2" },
    ],
  });
  expect(cards.map(({ key, title }) => ({ key, title }))).toEqual([
    { key: "request-unread", title: "Add TEST_PASSWORD" },
    { key: "request-late", title: "Add SMTP_PASSWORD" },
  ]);
});

// witness: apps/web/src/components/zerops/vault/vaultRequest.logic.ts | (word) => word.toLowerCase() → (word) => word
it("CS-ASKTITLE: A value asked for by a phrase of its own reads as one sentence, and a name keeps its capitals; breaks: a card says Add Your shop's Gmail address", () => {
  expect(
    [
      "Your shop's Gmail address",
      "The API key",
      "Who to call when a reminder fails",
      "Gmail app password",
      "STRIPE_KEY",
    ].map(vaultAskTitle),
  ).toEqual([
    "Add your shop's Gmail address",
    "Add the API key",
    "Add who to call when a reminder fails",
    "Add Gmail app password",
    "Add STRIPE_KEY",
  ]);
});

// witness: apps/web/src/components/chat/waitingPointer.logic.ts |   if (index > rendered.end) return "down"; →   if (index > rendered.end) return "up";
it("CS-POINTERWAY: The pointer's arrow points where its card lies: up for a card seen leaving above the view, in turns not read yet or in rows before those the list holds, down for one seen leaving below or in rows after them; in view, where it stands above the pointer, up; where none of that is known it draws no arrow; breaks: the arrow points up at a card below the view", () => {
  const rendered = { start: 40, end: 60 };
  const ways = [
    pointerWay({ seen: "above", index: 50, rendered, last: "down" }),
    pointerWay({ seen: "below", index: 50, rendered, last: "up" }),
    pointerWay({ seen: "here", index: 50, rendered, last: "down" }),
    pointerWay({ seen: null, index: 50, rendered, last: "down" }),
    pointerWay({ seen: null, index: null, rendered: null, last: null }),
    pointerWay({ seen: null, index: 12, rendered, last: null }),
    pointerWay({ seen: null, index: 75, rendered, last: "up" }),
    pointerWay({ seen: null, index: undefined, rendered, last: "up" }),
    pointerWay({ seen: null, index: 75, rendered: null, last: "up" }),
  ];
  expect(ways).toEqual(["up", "down", "up", "down", "up", "up", "down", null, null]);
});

// witness: apps/web/src/components/chat/waitingPointer.logic.ts |   return count > 1 || (count === 1 && seen !== "whole"); →   return count > 0;
it("CS-POINTERINVIEW: The one card that waits, wholly in view, has no pointer beside it; one cut by the view's edge, scrolled away or not seen yet has it, and several always do; breaks: a pill says Add a key over the very card that asks for it", () => {
  const stands = [
    pointerStands(1, "whole"),
    pointerStands(1, "here"),
    pointerStands(1, "above"),
    pointerStands(1, null),
    pointerStands(2, "whole"),
    pointerStands(0, null),
  ];
  expect(stands).toEqual([false, true, true, true, true, false]);
});
