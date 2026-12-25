import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { ORG } from "../__fixtures__/account.ts";
import type { OperationIntent } from "../model.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import { actState, mateActState, type ActEnd } from "./act.ts";

const STOP = {
  kind: "stop-preview-build",
  orgId: ORG,
  link: { appId: "app-1", number: 7 },
  buildId: "b-1",
  expectedRevision: 3,
} as unknown as OperationIntent;
const act = (store: AccountStore, end: ActEnd = "answer") =>
  actState.derive(readsOfState(store.state()), { requestId: "r1", orgId: ORG, end });
const receipt = (acceptance: unknown, outcome: unknown = { kind: "succeeded", evidence: "hq" }) =>
  ({
    kind: "operation-receipt",
    receipt: {
      requestId: "r1",
      operationId: "r1",
      executor: "hq",
      affected: [],
      handles: [],
      acceptance,
      outcome,
    },
  }) as never;

// witness: packages/client-runtime/src/data/projections/act.ts | if (end === "answer" && acceptance?.kind === "accepted" && !failedEnd) → if (false)
it("PJ-ACTANSWER: An act that ends on its answer is working until its owner answers and done with the owner's typed answer once it accepts, whatever the account shows yet; breaks: a Stop HQ answered keeps saying Stopping… while its build's row has not moved, or its 'already ended' answer is lost", () => {
  const store = makeAccountStore(AtomRegistry.make());
  store.dispatch({ kind: "operation-recorded", requestId: "r1", intent: STOP });
  expect(act(store).stage).toBe("working");
  store.dispatch(
    receipt({
      kind: "accepted",
      committed: [{ scope: { kind: "app-detail", appId: "app-1" }, cursor: "9" }],
      result: { buildId: "b-1", state: "passed" },
    }),
  );
  expect(act(store)).toEqual({ stage: "done", result: { buildId: "b-1", state: "passed" } });
  // The same answer, read as an act that ends once the account holds it, still waits.
  expect(act(store, "applied").stage).toBe("working");
});

// witness: packages/client-runtime/src/data/projections/act.ts | code: progress.stage === "refused" ? (progress.code ?? null) : null, → code: null,
it("PJ-ACTREFUSED: A refused act carries its owner's code and words for its act to say, and a lost answer is unconfirmed, never failed; breaks: a refusal said in a generic sentence, or a lost answer shown as a failure the person retries into a second Stop", () => {
  const store = makeAccountStore(AtomRegistry.make());
  store.dispatch({ kind: "operation-recorded", requestId: "r1", intent: STOP });
  store.dispatch({ kind: "operation-uncertain", requestId: "r1" });
  expect(act(store)).toMatchObject({ stage: "working" });
  store.dispatch({ kind: "operation-lookup-failed", requestId: "r1" });
  expect(act(store)).toEqual({ stage: "unconfirmed", taken: false, next: null });
  const refused = makeAccountStore(AtomRegistry.make());
  refused.dispatch({ kind: "operation-recorded", requestId: "r1", intent: STOP });
  refused.dispatch(
    receipt(
      { kind: "refused", reason: "Build not found.", code: "build_not_found" },
      { kind: "pending" },
    ),
  );
  expect(act(refused)).toEqual({
    stage: "failed",
    code: "build_not_found",
    reason: "Build not found.",
    taken: false,
  });
});

// witness: packages/client-runtime/src/data/projections/act.ts | progress.stage === "refused" && progress.change !== undefined → progress.stage === "refused" && progress.change === undefined
it("PJ-ACTREFUSEDCHANGE: A refused act carries the change its owner says it waits on; breaks: a held Update names a change and offers no way to it", () => {
  const store = makeAccountStore(AtomRegistry.make());
  store.dispatch({ kind: "operation-recorded", requestId: "r1", intent: STOP });
  store.dispatch(
    receipt(
      { kind: "refused", reason: "Change #41 waits.", code: "change_half_merged", change: 41 },
      { kind: "pending" },
    ),
  );
  expect(act(store)).toMatchObject({ stage: "failed", code: "change_half_merged", change: 41 });
});

const SEND = {
  kind: "mate-engine-send",
  environmentId: "env-1",
  conversationId: "c-1",
  text: "go on",
  pictures: 0,
} as unknown as OperationIntent;
const engineReceipt = (requestId: string, acceptance: unknown, outcome: unknown) =>
  ({
    kind: "operation-receipt",
    receipt: {
      requestId,
      operationId: requestId,
      executor: "mate",
      affected: [],
      handles: [],
      acceptance,
      outcome,
    },
  }) as never;
const mateAct = (store: AccountStore, commandId = "m1") =>
  mateActState.derive(readsOfState(store.state()), commandId);

// witness: packages/client-runtime/src/data/projections/act.ts | const LOST: ActState = { stage: "unconfirmed", taken: false, next: null }; → const LOST: ActState = { stage: "failed", code: null, reason: null, taken: false };
it("PJ-MATEACT: A write to a Mate's conversation is nothing until the engine records its press's id, working while sent, failed in the engine's code and words, unconfirmed when its answer is lost, and a steer the run no longer took follows its resend; breaks: a lost answer shown as a failure the person sends twice, or a resent message read as refused", () => {
  const store = makeAccountStore(AtomRegistry.make());
  expect(mateAct(store)).toBeNull();
  store.dispatch({ kind: "operation-recorded", requestId: "m1", intent: SEND });
  expect(mateAct(store)?.stage).toBe("working");
  store.dispatch({ kind: "operation-uncertain", requestId: "m1" });
  expect(mateAct(store)?.stage).toBe("working");
  store.dispatch({ kind: "operation-lookup-failed", requestId: "m1" });
  expect(mateAct(store)).toEqual({ stage: "unconfirmed", taken: false, next: null });

  const refused = makeAccountStore(AtomRegistry.make());
  refused.dispatch({ kind: "operation-recorded", requestId: "m1", intent: SEND });
  refused.dispatch(
    engineReceipt(
      "m1",
      { kind: "refused", reason: "This conversation is archived.", code: "archived" },
      { kind: "pending" },
    ),
  );
  expect(mateAct(refused)).toEqual({
    stage: "failed",
    code: "archived",
    reason: "This conversation is archived.",
    taken: false,
  });

  const steered = makeAccountStore(AtomRegistry.make());
  steered.dispatch({ kind: "operation-recorded", requestId: "m1", intent: SEND });
  steered.dispatch(
    engineReceipt(
      "m1",
      { kind: "refused", reason: "Nothing is running.", code: "run-not-running" },
      { kind: "pending" },
    ),
  );
  steered.dispatch({ kind: "operation-recorded", requestId: "m1#next", intent: SEND });
  steered.dispatch(
    engineReceipt(
      "m1#next",
      { kind: "accepted", result: { seq: 4 } },
      { kind: "succeeded", evidence: "engine" },
    ),
  );
  expect(mateAct(steered)).toEqual({ stage: "done", result: { seq: 4 } });
});

// witness: packages/client-runtime/src/data/projections/act.ts | if (end === "settled") return settledAct(progress, record?.sentAt ?? null, acceptance); → if (false)
it("PJ-ACTSETTLED: An act that ends on its own attempt stays working after its owner accepted and the account holds the answer's deliveries, until the owner's facts settle that attempt; breaks: a Merge reads done the moment HQ took the claim, while its merge still runs", () => {
  const store = makeAccountStore(AtomRegistry.make());
  store.dispatch({ kind: "operation-recorded", requestId: "r1", intent: STOP });
  store.dispatch(
    receipt({ kind: "accepted", committed: [], result: { merge: "m1" } }, { kind: "pending" }),
  );
  // The account holds every delivery the answer named, so an act that ends there is done.
  expect(act(store, "applied").stage).toBe("done");
  expect(act(store, "settled").stage).toBe("working");
  store.dispatch(
    receipt({ kind: "accepted", result: { merge: "m1" } }, { kind: "succeeded", evidence: "hq" }),
  );
  expect(act(store, "settled")).toEqual({ stage: "done", result: { merge: "m1" } });
});
