import {
  EventId,
  ProviderDriverKind,
  RuntimeRequestId,
  SessionId,
  ThreadId,
  TurnHandle,
  TurnId,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { translate } from "../../engine/bridge/translate.ts";
import { openCodePendingPermissionAtTurnEnd } from "../Layers/OpenCodeAdapter.ts";

// witness: apps/server/src/provider/Layers/OpenCodeAdapter.ts | requestType: mapPermissionToRequestType(action), decision: "cancel" → requestType: mapPermissionToRequestType(action)
it("PA-OCAPPROVAL: If an OpenCode turn stops before the person answers, the bridge closes the pending approval as cancelled", () => {
  const threadId = ThreadId.make("thread");
  const turn = TurnHandle.make("run");
  const base = {
    provider: ProviderDriverKind.make("opencode"),
    threadId,
    turnId: TurnId.make("turn"),
    createdAt: "2026-12-28T00:00:00.000Z",
  };
  const requestId = RuntimeRequestId.make("permission");
  const signals = translate({ driver: "opencode", threadId }, [
    { kind: "start", session: SessionId.make("session"), from: "fresh" },
    { kind: "started" },
    { kind: "send", turn, mode: "new" },
    { kind: "sent", turn, nativeTurn: base.turnId },
    {
      kind: "event",
      event: {
        ...base,
        eventId: EventId.make("asked"),
        requestId,
        type: "request.opened",
        payload: { requestType: "command_execution_approval", detail: "pwd" },
      },
    },
    {
      kind: "event",
      event: {
        ...base,
        eventId: EventId.make("closed"),
        requestId,
        type: "request.resolved",
        payload: openCodePendingPermissionAtTurnEnd("shell"),
      },
    },
    {
      kind: "event",
      event: {
        ...base,
        eventId: EventId.make("stopped"),
        type: "turn.aborted",
        payload: { reason: "Interrupted by user." },
      },
    },
  ]);
  expect(signals.filter((signal) => signal.type === "request.closed")).toMatchObject([
    { how: "cancelled" },
  ]);
});
