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

/** One organization's waiting operations, and whether a lost Continue of `op-1` is done by them. */
function waitingRows() {
  const store = makeAccountStore(AtomRegistry.make());
  const scope = hqOrgWaitsScope(ORG);
  let revision = 0;
  return {
    waiting: (rows: ReadonlyArray<{ readonly key: string; readonly since?: string }>) => {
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
              value: {
                rows: rows.map((row) => ({ kind: "operation", need: "token_expired", ...row })),
              },
              revision: { kind: "hq", incarnation: "i", revision },
            },
          ],
        },
      ] as ReadonlyArray<AccountInput>)
        store.dispatch(input);
    },
    done: (since?: string) =>
      (continueOperation?.effectHandles?.(
        readsOfState(store.state()),
        { ...CONTINUE, ...(since === undefined ? {} : { since }) },
        undefined,
      )?.length ?? 0) > 0,
  };
}

// witness: packages/client-runtime/src/data/operations/hqWrites.ts | waits.kind === "known" && → waits.kind !== "known" ||
it("OP-CONTINUEROW: A Continue whose answer was lost, pressed on the organization's waiting row, is done once that row is gone, and not while it stands or the rows are unread; breaks: the press stays busy for good, or says done over an operation that still waits", () => {
  const { waiting, done } = waitingRows();
  expect(done()).toBe(false);
  waiting([{ key: "op-1" }, { key: "op-2" }]);
  expect(done()).toBe(false);
  waiting([{ key: "op-2" }]);
  expect(done()).toBe(true);
});

// witness: packages/client-runtime/src/data/operations/hqWrites.ts | (intent.since === undefined || row.since === intent.since) → true
it("OP-CONTINUESINCE: A Continue whose operation waits again is done, and one whose operation still waits as it did is not; breaks: HQ took the Continue, the operation stopped again at once, and its new row's button stays taken by the old press", () => {
  const { waiting, done } = waitingRows();
  waiting([{ key: "op-1", since: "2026-12-29T20:00:00Z" }]);
  expect(done("2026-12-29T20:00:00Z")).toBe(false);
  waiting([{ key: "op-1", since: "2026-12-29T20:05:00Z" }]);
  expect(done("2026-12-29T20:00:00Z")).toBe(true);
  expect(done("2026-12-29T20:05:00Z")).toBe(false);
});
