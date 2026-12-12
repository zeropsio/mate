import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { ORG } from "../__fixtures__/account.ts";
import type { OperationIntent } from "../model.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import { actState, type ActEnd } from "./act.ts";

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
