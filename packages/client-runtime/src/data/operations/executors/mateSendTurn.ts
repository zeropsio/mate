/** Receipt sink for the sanctioned turn command and conversation replay transport. */
import { Atom, type AtomRegistry } from "effect/reactivity";
import type { AccountStore } from "../../store.ts";
import { sentAsk } from "../../projections/sentAsk.ts";
import type { SentAsk } from "../mateSendTurn.ts";

export function makeSendTurnReceipts(store: AccountStore, registry: AtomRegistry.AtomRegistry) {
  let closed = false;
  // Only own-action identities are indexed here. Words and outcomes live in operation records.
  const environments = new Set<string>();
  const latest = Atom.family((environmentId: string) =>
    Atom.make<string | null>(null).pipe(
      Atom.keepAlive,
      Atom.withLabel(`last-send:${environmentId}`),
    ),
  );
  const requestId = (environmentId: string, messageId: string) =>
    JSON.stringify(["send", environmentId, messageId]);
  const receipt = (id: string, seq: number | undefined, withdrawn: boolean) => {
    const record = store.state().operations.get(id);
    if (record?.intent.kind !== "mate-send-turn") return;
    store.dispatch({
      kind: "operation-receipt",
      receipt: {
        requestId: id,
        operationId: record.intent.messageId,
        executor: "mate",
        affected: [],
        handles: [record.intent.messageId],
        acceptance: { kind: "accepted", ...(seq === undefined ? {} : { result: { seq } }) },
        outcome: withdrawn
          ? { kind: "cancelled", evidence: "Its person took it back before an agent had it." }
          : { kind: "pending" },
      },
    });
  };
  return {
    requested(environmentId: string, intent: SentAsk) {
      if (closed) return;
      const id = requestId(environmentId, intent.messageId);
      store.dispatch({
        kind: "operation-recorded",
        requestId: id,
        intent: { kind: "mate-send-turn", environmentId, ...intent },
      });
      environments.add(environmentId);
      registry.set(latest(environmentId), id);
    },
    /**
     * Its conversation took it at `seq`, the head the engine answered with: the conversation's row
     * says it once it reaches that head (`mateSendTurn.reflected`).
     */
    accepted(environmentId: string, messageId: string, seq: number | undefined) {
      if (!closed) receipt(requestId(environmentId, messageId), seq, false);
    },
    /** Taken back while it waited: it was never said, so it is no longer the last word. */
    withdrawn(environmentId: string, messageId: string) {
      if (!closed) receipt(requestId(environmentId, messageId), undefined, true);
    },
    failed(environmentId: string, messageId: string, mayHaveSent = true) {
      if (closed) return;
      if (!mayHaveSent) {
        store.dispatch({
          kind: "operation-unsent",
          requestId: requestId(environmentId, messageId),
          reason: "The turn command was not sent; its words were restored to the draft.",
        });
        return;
      }
      store.dispatch({
        kind: "operation-exhausted",
        requestId: requestId(environmentId, messageId),
        unobservable: {
          nextActor: "you",
          nextAction: "Read this conversation before sending again.",
          reason: "The send did not finish here; its words were restored to the draft.",
        },
      });
    },
    atom(environmentId: string) {
      return Atom.make((get) => get(store.data.project(sentAsk, get(latest(environmentId)))));
    },
    close() {
      closed = true;
      for (const environmentId of environments) registry.set(latest(environmentId), null);
      environments.clear();
    },
  };
}
