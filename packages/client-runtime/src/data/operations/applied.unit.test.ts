import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { ORG } from "../__fixtures__/account.ts";
import { linkKeys, type OperationIntent } from "../model.ts";
import { makeAccountStore } from "../store.ts";
import { waitForOperationApplied } from "./applied.ts";

const DISCONNECT = {
  kind: "disconnect-git-remote",
  orgId: ORG,
  appId: "app-1",
  hqProjectId: "hq-1",
  repo: "shop",
} as unknown as OperationIntent;

// witness: packages/client-runtime/src/data/operations/applied.ts | else if (outOfSight(read, operation, receipt, orgId)) → else if (!outOfSight(read, operation, receipt, orgId))
it("OP144: An accepted write's wait for the HQ deliveries its receipt names ends unconfirmed once HQ's link stops observing, and not before; breaks: a wait whose deliveries can no longer arrive never ends, or one gives up while they still can", async () => {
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
      acceptance: {
        kind: "accepted",
        committed: [{ scope: { kind: "app-detail", appId: "app-1" }, cursor: "7" }],
      },
      outcome: { kind: "pending" },
    },
  });
  let ended: string | undefined;
  const applying = waitForOperationApplied(store, "r1").then((answer) => (ended = answer));
  await Promise.resolve();
  expect(ended).toBeUndefined();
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
  expect(await applying).toBe("unconfirmed");
});
