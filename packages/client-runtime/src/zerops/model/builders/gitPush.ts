import {
  readNumber,
  readRecord,
  readString,
  readStringArray,
  callCardSource,
} from "../../cards/decode.ts";
import { deployFailureWords, readFailureClassification } from "../../operations/failureWords.ts";
import type { ZeropsCall, ZeropsOperationPullRequest } from "../types.ts";

/**
 * What a git push came to (`internal/tools/deploy_git_push.go`): `pushed` —
 * nothing built by this call, whether nothing is wired to build (a Mate's own
 * change in HQ among them) or zcp could not watch; `upToDate` — the remote
 * already had every commit; `delivered` — the build the push triggered was
 * watched to ACTIVE; `buildFailed` — that build failed or was cancelled;
 * `buildUnconfirmed` — it never appeared, or was still running when zcp
 * stopped watching; `refused` — zcp's `gitPushPrerequisites`, nothing pushed.
 */
export type GitPushOutcome =
  | "pushed"
  | "upToDate"
  | "delivered"
  | "buildFailed"
  | "buildUnconfirmed"
  | "refused";

/**
 * `internal/ops/deploy_common.go` `GitPushResult`, with the change
 * `deployGitPushResponse` adds for a push to this Mate's HQ — or zcp's
 * `gitPushPrerequisites`, which answers `GIT_TOKEN_MISSING` as a call that
 * succeeded. Only the fields the card reads.
 */
export interface GitPushResult {
  readonly outcome: GitPushOutcome;
  readonly status: string;
  readonly branch: string | undefined;
  readonly message: string | undefined;
  /** Where the push's build lands — a standard pair's stage half. */
  readonly buildTarget: string | undefined;
  /** The watched build's last appVersion status, or `NOT_OBSERVED`. */
  readonly buildStatus: string | undefined;
  readonly verifyTarget: string | undefined;
  readonly failureCause: string | undefined;
  readonly buildLogs: ReadonlyArray<string>;
  readonly pullRequest: ZeropsOperationPullRequest | undefined;
}

/**
 * A build that did not land: an appVersion's `*_FAILED`, or the watch's own
 * `FAILED` / `CANCELED`. zcp's watch ends only on ACTIVE, FAILED and
 * CANCELED (`internal/ops/build_watch.go`), so a `BUILD_FAILED` comes back as
 * a watch that gave up — and still failed.
 */
const FAILED_BUILD_STATUS = /FAIL|CANCEL/u;

function gitPushOutcome(
  status: string,
  buildStatus: string | undefined,
): GitPushOutcome | undefined {
  switch (status) {
    case "DELIVERED":
      return "delivered";
    case "NOTHING_TO_PUSH":
      return "upToDate";
    case "GIT_TOKEN_MISSING":
      return "refused";
    case "PUSHED":
      return buildStatus === undefined
        ? "pushed"
        : FAILED_BUILD_STATUS.test(buildStatus)
          ? "buildFailed"
          : "buildUnconfirmed";
    default:
      return undefined;
  }
}

/** A git push's result, or undefined for any other document — a deploy's among them. */
export function decodeGitPushResult(
  document: Record<string, unknown> | undefined,
): GitPushResult | undefined {
  const status = readString(document?.status);
  if (document === undefined || status === undefined) {
    return undefined;
  }
  const buildStatus = readString(document.buildStatus);
  const outcome = gitPushOutcome(status, buildStatus);
  if (outcome === undefined) {
    return undefined;
  }
  return {
    outcome,
    status,
    branch: readString(document.branch),
    message: readString(document.message),
    buildTarget: readString(document.buildTarget),
    buildStatus,
    verifyTarget: readString(document.verifyTarget),
    failureCause: deployFailureWords(readFailureClassification(document.failureClassification)),
    buildLogs: readStringArray(document.buildLogs),
    pullRequest: decodePullRequest(readRecord(document.pullRequest)),
  };
}

/**
 * The Draft a finished git push says it went to (`pullRequest`), read off the call alone: a
 * helper's push, which draws no card, still names the Draft it changed. None for any other call.
 */
export function pushedDraftOfCall(call: ZeropsCall): number | undefined {
  if (call.toolName !== "zerops_deploy" || call.status === "failed") return undefined;
  return decodeGitPushResult(callCardSource(call)?.document)?.pullRequest?.number;
}

/** The change a push lands through, by its number in the application. */
function decodePullRequest(
  record: Record<string, unknown> | undefined,
): ZeropsOperationPullRequest | undefined {
  const number = readNumber(record?.number);
  return number === undefined ? undefined : { number };
}
