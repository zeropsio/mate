import { makeAccountStore, type OperationExecutor } from "@t3tools/client-runtime/data";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { kitExecutors } from "~/design/mount";
import { accountOperations } from "~/zerops/accountOperations";

// witness: apps/web/src/zerops/accountOperations.ts | pressAttemptFor(held, → pressAttemptFor(null,
it("CDS+1: A press repeated after its answer was lost goes under the same request id and asks HQ again, and a press after HQ answered goes under a new one; breaks: a second press starts a second operation, or a press after an answer reuses the finished request", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const sent: string[] = [];
  let lost = 1;
  const submit: OperationExecutor["submit"] = (id) => {
    sent.push(id);
    if (lost-- > 0) return Effect.fail({ outcome: "uncertain-acceptance", message: "No answer." });
    return Effect.succeed({
      requestId: id,
      operationId: id,
      executor: "hq",
      affected: [],
      handles: [],
      acceptance: { kind: "accepted" },
      outcome: { kind: "succeeded", evidence: "HQ set it." },
    } as const);
  };
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    hq: { ...kitExecutors.hq, submit },
  });
  const intent = {
    kind: "set-draft-mode",
    orgId: "example",
    appId: "shop",
    mode: "step-by-step",
  } as const;

  const first = await operations.press(intent);
  expect(first.progress.stage).toBe("uncertain");
  const again = await operations.press(intent);
  expect(again.requestId).toBe(first.requestId);
  expect(sent).toEqual([first.requestId, first.requestId]);
  expect(again.progress.stage).not.toBe("uncertain");

  const next = await operations.press(intent);
  expect(next.requestId).not.toBe(first.requestId);
  expect(sent).toEqual([first.requestId, first.requestId, next.requestId]);
});

// witness: apps/web/src/zerops/accountOperations.ts | stage === "unknown" || → stage === "done" ||
it("CDS+2: A press whose request id a screen read first goes under that id, and presses on two repositories of one application hold an id each; breaks: a repository's row follows a request that was never sent, or a press on one repository asks about another's", async () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const sent: string[] = [];
  const submit: OperationExecutor["submit"] = (id) => {
    sent.push(id);
    return Effect.succeed({
      requestId: id,
      operationId: id,
      executor: "hq",
      affected: [],
      handles: [],
      acceptance: { kind: "accepted" },
      outcome: { kind: "succeeded", evidence: "HQ disconnected it." },
    } as const);
  };
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    hq: { ...kitExecutors.hq, submit },
  });
  const disconnect = (repo: string) =>
    ({
      kind: "disconnect-git-remote",
      orgId: "example",
      appId: "shop",
      hqProjectId: "hq-1",
      repo,
    }) as const;

  const { requestId } = operations.pressId(disconnect("app"));
  const other = operations.pressId(disconnect("eval3")).requestId;
  await operations.press(disconnect("app"));
  await operations.press(disconnect("eval3"));
  expect(other).not.toBe(requestId);
  expect(sent).toEqual([requestId, other]);
});
