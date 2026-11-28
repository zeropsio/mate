import { hqKeptGitQuestions, makeAccountStore } from "@t3tools/client-runtime/data";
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
it("MN+1: A kept-code answer pressed in the design kit is recorded as unsent and displays the executor's reason; breaks: the kit hangs waiting for an answer or loses the refusal", async () => {
  const { registry, store, orgId, readQuestion } = keptCodeQuestionFixture();
  const operations = accountOperations(store, registry, kitExecutors);
  const { question, requestId } = readQuestion();
  const { progress } = await operations.submit(
    { kind: "answer-kept-git", orgId, appId: question.appId, answer: "keep" },
    requestId,
  );
  expect(progress).toMatchObject({ stage: "unsent", reason: expect.any(String) });
  expect(readQuestion()).toMatchObject({
    pending: false,
    message: progress.stage === "unsent" ? progress.reason : undefined,
  });
});
