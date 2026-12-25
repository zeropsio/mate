import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { ORG } from "../__fixtures__/account.ts";
import { detailScopeOf } from "../demand.ts";
import { linkKeys, type OperationIntent } from "../model.ts";
import { hqDeliveryKey } from "../operations/applied.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import { pressProgress } from "./project/pressProgress.ts";

const APP = "app-1";
const DISCONNECT = {
  kind: "disconnect-git-remote",
  orgId: ORG,
  appId: APP,
  repo: "shop",
} as unknown as OperationIntent;
const progress = (store: AccountStore) =>
  pressProgress.derive(readsOfState(store.state()), { requestId: "r1", orgId: ORG });

// witness: packages/client-runtime/src/data/projections/project/pressProgress.ts | return progress.next === "asking-owner" ? SENDING : UNSURE; → return SENDING;
it("PJ377: A press whose answer was lost is on its way while Mate asks again by itself, unconfirmed once nothing answered, and applied once its receipt says it succeeded and every HQ delivery the receipt names has arrived; breaks: a lost answer nobody finds reads as still sending, or a press reads applied while its row still shows what it changed", () => {
  const store = makeAccountStore(AtomRegistry.make());
  store.dispatch({ kind: "operation-recorded", requestId: "r1", intent: DISCONNECT });
  expect(progress(store)).toEqual({ stage: "sending" });
  store.dispatch({ kind: "operation-uncertain", requestId: "r1" });
  expect(progress(store)).toEqual({ stage: "sending" });
  store.dispatch({ kind: "operation-lookup-failed", requestId: "r1" });
  expect(progress(store)).toEqual({ stage: "unconfirmed", taken: false });
  store.dispatch({
    kind: "operation-receipt",
    receipt: {
      requestId: "r1",
      operationId: "r1",
      executor: "hq",
      affected: [],
      handles: [],
      acceptance: {
        kind: "accepted",
        committed: [{ scope: { kind: "app-detail", appId: APP }, cursor: "7" }],
      },
      outcome: { kind: "succeeded", evidence: "hq" },
    },
  });
  expect(progress(store)).toEqual({ stage: "sending" });
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [{ scope: detailScopeOf(ORG, { family: "hqAppDetail", ownerId: APP }), generation: 0 }],
    reset: false,
    rows: [],
    removals: [],
    hq: { key: hqDeliveryKey(ORG, { kind: "app-detail", appId: APP }), cursor: "7" },
  });
  expect(progress(store)).toEqual({ stage: "applied" });
});

// witness: packages/client-runtime/src/data/projections/project/pressProgress.ts | if (outOfSight(read, record, receipt, orgId)) return UNSEEN; → if (committed !== undefined && outOfSight(read, record, receipt, orgId)) return UNSEEN;
it("PJ378: A press HQ says succeeded whose receipt names no deliveries reads applied while HQ's link observes and unconfirmed once it stops, so its row never stays working; breaks: a disconnect's row keeps saying working after HQ's link pauses, or a press reads unconfirmed while the link still observes", () => {
  const store = makeAccountStore(AtomRegistry.make());
  store.dispatch({ kind: "operation-recorded", requestId: "r1", intent: DISCONNECT });
  store.dispatch({
    kind: "operation-receipt",
    receipt: {
      requestId: "r1",
      operationId: "r1",
      executor: "hq",
      affected: [],
      handles: [],
      acceptance: { kind: "accepted" },
      outcome: { kind: "succeeded", evidence: "hq" },
    },
  });
  expect(progress(store)).toEqual({ stage: "applied" });
  store.dispatch({
    kind: "stream",
    key: linkKeys.hq(ORG),
    now: 0,
    event: {
      kind: "fault",
      fault: { outcome: "definitive-refusal", message: "Signed out." },
      jitter: 0,
    },
  });
  expect(progress(store)).toEqual({ stage: "unconfirmed", taken: true });
});
