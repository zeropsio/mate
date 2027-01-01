import {
  hqKeptGitQuestions,
  makeAccountStore,
  type OperationExecutor,
} from "@t3tools/client-runtime/data";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { kitExecutors } from "~/design/mount";
import { accountOperations } from "~/zerops/accountOperations";

function keptCodeQuestionFixture() {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const orgId = "example";
  const question = {
    appId: "shop",
    appName: "Shop",
    projectId: "shop-project",
    projectName: null,
    askedAt: "2026-11-28T12:00:00Z",
    repos: ["site"],
    setup: false,
    environments: [],
  };
  store.dispatch({
    kind: "baseline-commit",
    scope: `hq:${orgId}:kept-git`,
    generation: 0,
    via: "hq-stream",
    members: [question.appId],
    rows: [
      {
        family: "hqKeptGit",
        id: question.appId,
        revision: { kind: "hq", incarnation: "fixture", revision: 1 },
        value: question,
      },
    ],
  });
  const readQuestion = () => registry.get(store.data.project(hqKeptGitQuestions, orgId))[0]!;
  return { registry, store, orgId, readQuestion };
}

// witness: apps/web/src/design/mount.tsx | outcome: "transient", → outcome: "definitive-refusal",
it("MN166: A kept-code answer pressed in the design kit is recorded as unsent and displays the executor's reason; breaks: the kit hangs waiting for an answer or loses the refusal", async () => {
  const { registry, store, orgId, readQuestion } = keptCodeQuestionFixture();
  const operations = accountOperations(store, registry, kitExecutors);
  const { question, requestId, deletes } = readQuestion();
  const { progress } = await operations.submit(
    {
      kind: "answer-kept-git",
      orgId,
      appId: question.appId,
      answer: "keep",
      seen: question.askedAt,
      deletes,
    },
    requestId,
  );
  expect(progress).toMatchObject({ stage: "unsent", reason: "The design kit sends nothing." });
  expect(readQuestion()).toMatchObject({
    pending: false,
    message: progress.stage === "unsent" ? progress.reason : undefined,
  });
});

// witness: packages/client-runtime/src/data/operations/coordinator.ts | if (held !== undefined) { → if (held !== undefined && held.submission !== "recorded") {
it("MN167: Two queued Delete code presses for the same question send one answer; breaks: a second press reaches HQ before its first answer returns", async () => {
  const { registry, store, orgId, readQuestion } = keptCodeQuestionFixture();
  const { question, requestId, deletes } = readQuestion();
  const reachedExecutor = Promise.withResolvers<void>();
  const returnReceipt = Promise.withResolvers<void>();
  let sends = 0;
  const submit: OperationExecutor["submit"] = (id) =>
    Effect.promise(async () => {
      sends++;
      reachedExecutor.resolve();
      await returnReceipt.promise;
      return {
        requestId: id,
        operationId: id,
        executor: "hq",
        affected: [{ family: "hqKeptGit", id: question.appId }],
        handles: [],
        acceptance: { kind: "accepted" },
        outcome: { kind: "succeeded", evidence: "HQ answered the question." },
      } as const;
    });
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    hq: { ...kitExecutors.hq, submit },
  });
  const intent = {
    kind: "answer-kept-git",
    orgId,
    appId: question.appId,
    answer: "delete",
    seen: question.askedAt,
    deletes,
  } as const;

  // Queue both presses from the same view and hold the first owner's answer.
  const first = Promise.resolve().then(() => operations.submit(intent, requestId));
  const second = Promise.resolve().then(() => operations.submit(intent, requestId));
  await reachedExecutor.promise;
  returnReceipt.resolve();
  await Promise.all([first, second]);

  expect(sends).toBe(1);
  expect(operations.readProgress(requestId)).toMatchObject({ stage: "done", outcome: "succeeded" });
});
