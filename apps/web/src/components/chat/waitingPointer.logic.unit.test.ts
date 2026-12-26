import {
  MIRROR_ASK_ACTIVITY_KIND,
  type MirrorAskActivityPayload,
  VAULT_ASK_ACTIVITY_KIND,
  type VaultAskActivityPayload,
} from "@t3tools/client-runtime/data";
import { deriveZeropsThreadModel } from "@t3tools/client-runtime/zerops/model";
import { EventId, type OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { vaultAskTitle } from "../zerops/vault/vaultRequest.logic";
import type { MessagesTimelineRow } from "./timelineRows/row";
import {
  drawnCards,
  openVaultAsks,
  pointerStands,
  pointerWay,
  waitingPointer,
} from "./waitingPointer.logic";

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
      { anchor: "request-saved", row: "row-1" },
      { anchor: "request-late", row: "row-2" },
    ],
  });
  expect(cards.map(({ key, title }) => ({ key, title }))).toEqual([
    { key: "request-unread", title: "Add TEST_PASSWORD" },
    { key: "request-late", title: "Add SMTP_PASSWORD" },
  ]);
});

/** The rows of the Mate's calls for one value, a minute apart from 08:00, by what zcp answered. */
const callRows = (answers: ReadonlyArray<Record<string, unknown>>) =>
  deriveZeropsThreadModel({
    activities: answers.map((answer, minute) => ({
      id: `call-${minute}`,
      tone: "tool",
      kind: "tool.completed",
      summary: "Tool call",
      turnId: "turn",
      createdAt: `2026-12-14T08:0${minute}:00.000Z`,
      payload: {
        toolCallId: `call-${minute}`,
        status: "completed",
        data: {
          toolName: "zerops_env",
          input: { action: "request", project: true, key: "TEST_PASSWORD" },
          zerops: { toolName: "zerops_env", resultText: JSON.stringify(answer) },
        },
      },
    })) as unknown as ReadonlyArray<OrchestrationThreadActivity>,
    runningTurnId: null,
  }).entries.flatMap((entry, index) =>
    entry.kind === "operation"
      ? [
          {
            kind: "vault-request",
            id: `row-${index}`,
            createdAt: entry.operation.anchorAt,
            operation: entry.operation,
          } as unknown as MessagesTimelineRow,
        ]
      : [],
  );

// witness: apps/web/src/components/chat/conversationCards.logic.ts | return record === null ? [] : [record.requestId]; → return [record?.requestId ?? asks?.[0]?.payload.requestId];
it("CS-POINTERCARD: The pointer leads to the card with the value's field, never to the plain line of a call that repeats its ask, nor to an earlier card of the same value already answered; breaks: a press on Add a key lands on a line with nowhere to type it", () => {
  const requested = { key: "TEST_PASSWORD", scope: "shared", sensitive: true };
  const repeated = { requested, alreadyAsked: "2026-12-14T08:00:00Z" };
  const first = vaultAsk("first", "TEST_PASSWORD", "open", "2026-12-14T08:00:01.000Z");
  const leadsTo = (
    rows: ReadonlyArray<MessagesTimelineRow>,
    records: ReadonlyArray<OrchestrationThreadActivity>,
  ) => ({
    drawn: drawnCards(rows, records),
    rows: waitingPointer({ asks: openVaultAsks(records), drawn: drawnCards(rows, records) }).map(
      ({ row }) => row,
    ),
  });
  const rows = callRows([{ requested }, repeated]);
  expect(rows).toHaveLength(2);
  // The repeat's row claims no card, so a reveal, which takes the last row that does, passes it.
  expect(leadsTo(rows, [first])).toEqual({
    drawn: [{ anchor: "first", row: "row-0" }],
    rows: ["row-0"],
  });
  // The first call is in turns not read yet: they are read back to.
  expect(leadsTo(rows.slice(1), [first])).toEqual({ drawn: [], rows: [null] });
  const saved = vaultAsk("first", "TEST_PASSWORD", "saved", "2026-12-14T08:00:01.000Z");
  const second = vaultAsk("second", "TEST_PASSWORD", "open", "2026-12-14T08:01:01.000Z");
  expect(leadsTo(callRows([{ requested }, { requested }]), [saved, second]).rows).toEqual([
    "row-1",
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
