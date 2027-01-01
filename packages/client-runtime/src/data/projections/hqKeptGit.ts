import type { KeptGitNamed, KeptGitQuestion } from "@t3tools/contracts";
import { hqKeptGitScope, keptGitRequestId } from "../families/hqKeptGit.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { operationProgress } from "./operation.ts";

/** A lost answer stays pending under its request: the person waits for HQ's record, never repeats it. */
export const KEPT_GIT_UNCONFIRMED =
  "Your answer isn't confirmed yet. Don't answer again: the question closes once it is recorded. Reload to check.";

export interface KeptGitQuestionView {
  readonly question: KeptGitQuestion;
  /** All the question says Delete code takes, as HQ is told it: it deletes nothing else. */
  readonly deletes: KeptGitNamed;
  readonly requestId: string;
  readonly pending: boolean;
  readonly message: string | null;
}
export const hqKeptGitQuestions: Projection<string, ReadonlyArray<KeptGitQuestionView>> = {
  name: "hqKeptGitQuestions",
  keyOf: (orgId) => orgId,
  equals: sameValue,
  derive: (read, orgId) =>
    read.members(hqKeptGitScope(orgId)).ids.flatMap((id) => {
      const fact = read.fact("hqKeptGit", id);
      if (fact.kind !== "known") return [];
      const question = fact.value;
      let attempt = 1;
      while (read.operation(keptGitRequestId(orgId, question, attempt)) !== undefined) attempt++;
      const previousId = keptGitRequestId(orgId, question, attempt - 1);
      const progress = attempt === 1 ? null : read.derived(operationProgress, previousId);
      const retryable = progress?.stage === "refused" || progress?.stage === "unsent";
      const pending = progress !== null && !retryable;
      return [
        {
          question,
          deletes: {
            repos: question.repos,
            setup: question.setup,
            environments: question.environments.map(({ id }) => id),
          },
          requestId: pending ? previousId : keptGitRequestId(orgId, question, attempt),
          pending,
          message:
            progress === null
              ? null
              : retryable
                ? (progress.reason ?? "Your answer wasn't taken.")
                : progress.stage === "uncertain" || progress.stage === "unresolved"
                  ? KEPT_GIT_UNCONFIRMED
                  : progress.stage === "done"
                    ? "Answer sent. This question closes in a moment."
                    : "Sending your answer…",
        },
      ];
    }),
};
