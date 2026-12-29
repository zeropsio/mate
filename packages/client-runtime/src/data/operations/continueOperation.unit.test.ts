import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { hqOrgWaitsScope } from "../families/hqNavigation.ts";
import type { AccountInput } from "../reducer.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { HQ_WRITE_KINDS } from "./hqWrites.ts";
import type { OperationKind } from "./kind.ts";

const ORG = "org";
const CONTINUE = { kind: "continue-operation", orgId: ORG, id: "op-1", row: true } as const;

const continueOperation = HQ_WRITE_KINDS.find((kind) => kind.kind === "continue-operation") as
  | OperationKind<"continue-operation">
  | undefined;

// witness: packages/client-runtime/src/data/operations/hqWrites.ts | waits.kind === "known" && → waits.kind !== "known" ||
it("OP-CONTINUEROW: A Continue whose answer was lost, pressed on the organization's waiting row, is done once that row is gone, and not while it stands or the rows are unread; breaks: the press stays busy for good, or says done over an operation that still waits", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const scope = hqOrgWaitsScope(ORG);
  let revision = 0;
  const waiting = (keys: ReadonlyArray<string>) => {
    revision += 1;
    for (const input of [
      { kind: "stream", key: scope, now: 0, event: { kind: "demand", demanded: true } },
      { kind: "stream", key: scope, now: 0, event: { kind: "attempt" } },
      { kind: "baseline-begin", scope, generation: revision },
      {
        kind: "baseline-commit",
        scope,
        generation: revision,
        via: "hq-stream",
        members: [ORG],
        rows: [
          {
            family: "hqOrgWaits",
            id: ORG,
            value: { rows: keys.map((key) => ({ kind: "operation", key, need: "token_expired" })) },
            revision: { kind: "hq", incarnation: "i", revision },
          },
        ],
      },
    ] as ReadonlyArray<AccountInput>)
      store.dispatch(input);
  };
  const done = () =>
    (continueOperation?.effectHandles?.(readsOfState(store.state()), CONTINUE, undefined)?.length ??
      0) > 0;
  expect(done()).toBe(false);
  waiting(["op-1", "op-2"]);
  expect(done()).toBe(false);
  waiting(["op-2"]);
  expect(done()).toBe(true);
});
