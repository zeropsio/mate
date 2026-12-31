import { expect, it } from "vite-plus/test";

import { accountOf } from "../__fixtures__/operations.ts";
import { hqKeptGitScope, keptGitRequestId } from "../families/hqKeptGit.ts";
import { readsOfState } from "../store.ts";
import { hqKeptGitQuestions, KEPT_GIT_UNCONFIRMED } from "./hqKeptGit.ts";

// witness: packages/client-runtime/src/data/projections/hqKeptGit.ts | const pending = progress !== null && !retryable; → const pending = progress !== null && progress.stage !== "submitting" && !retryable;
it("PJ169: A kept-code answer waits once recorded, offers another answer with the reason when unsent, and stays closed to another answer when unconfirmed; breaks: Delete code can be sent again while HQ might be taking it, or an unsent answer cannot be retried", () => {
  const orgId = "example";
  const question = {
    appId: "docs",
    appName: "Docs",
    projectId: "docs-stage",
    projectName: "Docs Stage",
    askedAt: "2026-11-28T12:00:00Z",
    repos: ["site"],
    setup: false,
    environments: [],
  };
  const store = accountOf([
    {
      kind: "baseline-commit",
      scope: hqKeptGitScope(orgId),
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
    },
  ]);
  const view = () => hqKeptGitQuestions.derive(readsOfState(store.state()), orgId)[0];
  const intent = {
    kind: "answer-kept-git",
    orgId,
    appId: question.appId,
    answer: "keep",
    seen: question.askedAt,
  } as const;
  const requestId = keptGitRequestId(orgId, question, 1);
  const nextRequestId = keptGitRequestId(orgId, question, 2);

  store.dispatch({ kind: "operation-recorded", requestId, intent });
  expect(view()).toMatchObject({ requestId, pending: true, message: expect.any(String) });
  expect(view()?.message).not.toBe(KEPT_GIT_UNCONFIRMED);

  const reason = "The HQ connection closed before the answer could be sent.";
  store.dispatch({ kind: "operation-unsent", requestId, reason });
  expect(view()).toMatchObject({ requestId: nextRequestId, pending: false, message: reason });

  store.dispatch({ kind: "operation-recorded", requestId: nextRequestId, intent });
  store.dispatch({ kind: "operation-uncertain", requestId: nextRequestId });
  expect(view()).toMatchObject({
    requestId: nextRequestId,
    pending: true,
    message: KEPT_GIT_UNCONFIRMED,
  });
});
