import type { HqGitTargetIntent as SharedGitIntent } from "@t3tools/shared/hqGitTargets";
/** Git intents carry operation identity and reviewed evidence; candidate secrets belong to the executor. */
import type { HqGitAdoption, HqRemoteProbe } from "@t3tools/shared/hqChanges";
import type { HqDeliveryAnswer } from "@t3tools/shared/hqDeploys";
import { HQ_REMOTE_WRITE_VERB, type HqApplicationVerb } from "@t3tools/shared/hqOffers";
import type { HqGitReleasePreflight } from "@t3tools/shared/hqRelease";
import type { OperationReceipt } from "../model.ts";
import type { ProjectionReads } from "../store.ts";
import type { IntentOf, OperationKind, Settlement } from "./kind.ts";
import { appDeliveriesDemand, environmentsWithJobs } from "../families/hqAppDeliveries.ts";

type GitInputs = {
  [K in SharedGitIntent["kind"]]: Omit<Extract<SharedGitIntent, { readonly kind: K }>, "kind">;
};
declare module "../model.ts" {
  interface OperationIntents extends GitInputs {}
  interface OperationResults {
    readonly "probe-git-remote": HqRemoteProbe;
    readonly "connect-git-remote": {
      readonly probe: HqRemoteProbe;
      readonly delivery?: HqDeliveryAnswer;
    };
    readonly "replace-git-remote-token": {
      readonly probe: HqRemoteProbe;
      readonly delivery?: HqDeliveryAnswer;
    };
    readonly "preview-git-environment": ReadonlyArray<HqGitAdoption>;
    readonly "preflight-git-release": ReadonlyArray<HqGitReleasePreflight>;
    readonly "run-git-again": HqDeliveryAnswer;
  }
}

/**
 * What admits each operation: a verb of the `can` it reads (the application's, or its Git
 * environment's), or `next-release`, HQ's own answer that the reader may review the next release.
 */
export const HQ_GIT_OPERATION_VERBS = {
  "probe-git-remote": HQ_REMOTE_WRITE_VERB,
  "connect-git-remote": HQ_REMOTE_WRITE_VERB,
  "replace-git-remote-token": HQ_REMOTE_WRITE_VERB,
  "disconnect-git-remote": HQ_REMOTE_WRITE_VERB,
  "update-git-remote-address": HQ_REMOTE_WRITE_VERB,
  "preview-git-environment": "add_git_environment",
  "add-git-environment": "add_git_environment",
  "remove-git-environment": "remove_git_environment",
  "preflight-git-release": "next-release",
  "run-git-again": "redeploy",
} as const satisfies Record<
  SharedGitIntent["kind"],
  HqApplicationVerb | "remove_git_environment" | "redeploy" | "next-release"
>;
export type HqGitTargetKind = keyof typeof HQ_GIT_OPERATION_VERBS;
export type HqGitTargetIntent = IntentOf<HqGitTargetKind>;
export type HqGitCandidateIntent = IntentOf<
  "probe-git-remote" | "connect-git-remote" | "replace-git-remote-token"
>;
export const isHqGitTargetIntent = (intent: {
  readonly kind: string;
}): intent is HqGitTargetIntent => Object.hasOwn(HQ_GIT_OPERATION_VERBS, intent.kind);
export const needsGitCandidate = (intent: HqGitTargetIntent): intent is HqGitCandidateIntent =>
  intent.kind === "probe-git-remote" ||
  intent.kind === "connect-git-remote" ||
  intent.kind === "replace-git-remote-token";

// The adapter normalizes owner receipts. No local remote/sha match manufactures acceptance.
const kind = <K extends HqGitTargetKind>(name: K): OperationKind<K> => ({
  kind: name,
  executor: "hq",
  reflected: (read, intent, receipt) =>
    receipt.outcome.kind !== "pending" || gitSettled(read, intent, receipt) !== null,
  settledBy: gitSettled,
  // Running a delivery again is settled by its pushes, which only the application's deploys list.
  observedIn: (intent: HqGitTargetIntent) =>
    intent.kind === "run-git-again"
      ? appDeliveriesDemand(intent.appId)
      : { family: "hqAppDetail", ownerId: intent.appId },
});
export const HQ_GIT_TARGET_KINDS = [
  kind("probe-git-remote"),
  kind("connect-git-remote"),
  kind("replace-git-remote-token"),
  kind("disconnect-git-remote"),
  kind("update-git-remote-address"),
  kind("preview-git-environment"),
  kind("add-git-environment"),
  kind("remove-git-environment"),
  kind("preflight-git-release"),
  kind("run-git-again"),
] as const;

/** Only the returned job identities and shas can settle Run again; no latest-job guess. */
function gitSettled(
  read: ProjectionReads,
  intent: HqGitTargetIntent,
  receipt: OperationReceipt,
): Settlement | null {
  if (intent.kind !== "run-git-again" || receipt.acceptance.kind !== "accepted") return null;
  const result = receipt.acceptance.result;
  if (result === undefined || typeof result !== "object" || result === null || !("jobs" in result))
    return null;
  const environments = environmentsWithJobs(read, intent.appId)?.environments;
  if (environments === undefined) return null;
  const environment = environments.find(
    (entry): entry is Extract<typeof entry, { readonly target: { readonly kind: "git" } }> =>
      entry.id === intent.environmentId && entry.target.kind === "git",
  );
  if (environment === undefined || result.jobs.length === 0) return null;
  const jobs = result.jobs.map((original) =>
    environment.jobs.find(
      (job) => job.kind === "push" && job.id === original.job && job.sha === original.sha,
    ),
  );
  const refused = jobs.find((job) => job?.state === "refused" || job?.state === "superseded");
  if (refused !== undefined)
    return {
      kind: "failed",
      reason: refused.reason ?? "This delivery ended without a hand-over.",
    };
  return jobs.every((job) => job?.state === "pushed") ? { kind: "succeeded" } : null;
}
