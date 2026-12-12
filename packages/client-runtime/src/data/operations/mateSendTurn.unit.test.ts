import { expect, it } from "@effect/vitest";
import { AtomRegistry } from "effect/reactivity";

import { makeAccountStore } from "../store.ts";
import { makeSendTurnReceipts } from "./executors/mateSendTurn.ts";
import { mateSendTurn } from "./mateSendTurn.ts";

const intent = {
  kind: "mate-send-turn",
  environmentId: "env-1",
  messageId: "message-2",
  threadId: "thread-1",
  text: "Keep the header blue.",
  at: "2026-12-12T10:00:00.000Z",
} as const;

// witness: packages/client-runtime/src/data/operations/executors/mateSendTurn.ts |       if (!closed) receipt(requestId(environmentId, messageId), undefined, true); →       if (!closed) receipt(requestId(environmentId, messageId), undefined, false);
it('OP-TAKENBACK: A message its person took back while it waited is no longer what this browser just sent; breaks: the menu line reads "You: …" for words that were never sent, after the Mate has answered since', () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const receipts = makeSendTurnReceipts(store, registry);
  const lastSent = () => registry.get(receipts.atom("env-1"))?.text;
  const { kind: _kind, environmentId: _environmentId, ...sent } = intent;
  receipts.requested("env-1", sent);
  receipts.accepted("env-1", "message-2", 40);
  expect(lastSent()).toBe("Keep the header blue.");
  receipts.withdrawn("env-1", "message-2");
  expect(lastSent()).toBeUndefined();
});

// witness: packages/client-runtime/src/data/operations/mateSendTurn.ts |     return row.kind === "known" && row.value.revision.seq >= result.seq; →     return row.kind === "known" && row.value.revision.seq > result.seq;
it('OP-SAIDROW: What this browser sent is said by its conversation once the conversation\'s row reaches the head the engine took it at, and not before; breaks: the menu line keeps "You: …" after the Mate has answered, until a reload', () => {
  const said = (rowSeq: number | null) =>
    mateSendTurn.reflected(
      {
        fact: () =>
          rowSeq === null
            ? { kind: "unknown" }
            : {
                kind: "known",
                value: { revision: { environmentId: "env-1", epoch: 1, seq: rowSeq } },
              },
      } as never,
      intent,
      {
        requestId: "send",
        operationId: "message-2",
        executor: "mate",
        affected: [],
        handles: ["message-2"],
        acceptance: { kind: "accepted", result: { seq: 40 } },
        outcome: { kind: "pending" },
      },
    );
  expect([said(null), said(39), said(40), said(52)]).toEqual([false, false, true, true]);
});
