import { EngineOperationFailed } from "@t3tools/client-runtime/data/fixtures";
import { OrchestrationDispatchCommandError } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { queuedSendOutcome } from "./ChatView.logic";

/** A send the engine refused with its code, as a queued send's failure carries it. */
const refused = (code: string, message: string) => ({
  kind: "error" as const,
  error: new OrchestrationDispatchCommandError({
    message,
    cause: new EngineOperationFailed({ outcome: "refused", message, code }),
  }),
});

// witness: apps/web/src/zerops/sendRefusal.ts |   return code !== null && TOO_LATE.has(code); →   return false;
it("RPB-STALEPRESS: A queued Try again or Continue the engine refuses as too late (a run already went on with the run that broke off, or newer work came after it) is dropped with the engine's words, while any other refusal is held for the person to retry; breaks: a stale Continue sits in the queue as Didn't send, and each retry is refused again", () => {
  expect(queuedSendOutcome(refused("run-continued", "It already went on."), 0)).toEqual({
    action: "drop",
    reason: "It already went on.",
  });
  expect(queuedSendOutcome(refused("nothing-to-continue", "Newer work came after it."), 0)).toEqual(
    { action: "drop", reason: "Newer work came after it." },
  );
  expect(queuedSendOutcome(refused("run-ended", "That turn is over."), 0)).toEqual({
    action: "hold",
    reason: "That turn is over.",
  });
});
