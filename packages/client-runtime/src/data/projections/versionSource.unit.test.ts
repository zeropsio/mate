import { expect, it } from "vite-plus/test";

import { liveZerops, ORG } from "../__fixtures__/account.ts";
import { versionScope } from "../families/version.ts";
import { emptyAccount } from "../model.ts";
import { reduceAccount, type AccountInput } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { versionSource } from "./versionSource.ts";

const event = (key: string, streamEvent: object): AccountInput =>
  ({ kind: "stream", key, now: 0, event: streamEvent }) as AccountInput;

// witness: packages/client-runtime/src/data/projections/versionSource.ts | if (stream.phase === "refused") return { kind: "not-listed" }; → if (stream.phase === "refused") return { kind: "awaited" };
it("PJ23: A version whose read by id the platform refuses is said not listed, never still awaited", () => {
  const scope = versionScope(ORG, "v2");
  const asked = [
    ...liveZerops({ running: [] }),
    event(scope, { kind: "demand", demanded: true }),
    event(scope, { kind: "attempt" }),
  ];
  const refusal = event(scope, {
    kind: "fault",
    jitter: 0,
    fault: { outcome: "definitive-refusal", message: "HTTP 400" },
  });
  const said = (inputs: ReadonlyArray<AccountInput>) =>
    versionSource.derive(
      readsOfState(
        inputs.reduce((state, input) => reduceAccount(state, input).state, emptyAccount),
      ),
      { orgId: ORG, versionId: "v2" },
    );
  expect([said(asked), said([...asked, refusal])]).toEqual([
    { kind: "awaited" },
    { kind: "not-listed" },
  ]);
});
