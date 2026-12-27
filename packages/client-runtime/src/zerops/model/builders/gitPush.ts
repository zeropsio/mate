import {
  readNumber,
  readRecord,
  readString,
  readStringArray,
  callCardSource,
} from "../../cards/decode.ts";
import { type DeployEnd, readPushEnds } from "../deployEnd.ts";
import type { ZeropsCall, ZeropsOperationPullRequest } from "../types.ts";

/**
 * What a git push came to (`internal/tools/deploy_git_push.go`): `pushed` —
 * nothing built by this call, whether nothing is wired to build (a Mate's own
 * change in HQ among them) or zcp could not watch; `upToDate` — the remote
 * already had every commit; `built` — it started builds, whose ends say the
 * rest; `refused` — zcp's `gitPushPrerequisites`, nothing pushed.
 */
type GitPushOutcome = "pushed" | "upToDate" | "built" | "refused";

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
  readonly ends: ReadonlyArray<DeployEnd>;
  readonly buildLogs: ReadonlyArray<string>;
  readonly runtimeLogs: ReadonlyArray<string>;
  readonly pullRequest: ZeropsOperationPullRequest | undefined;
}

const OUTCOMES: Readonly<Record<string, GitPushOutcome>> = {
  DELIVERED: "built",
  PUSHED: "pushed",
  NOTHING_TO_PUSH: "upToDate",
  GIT_TOKEN_MISSING: "refused",
};

/** A git push's result, or undefined for any other document — a deploy's among them. */
export function decodeGitPushResult(
  document: Record<string, unknown> | undefined,
): GitPushResult | undefined {
  const status = readString(document?.status);
  if (document === undefined || status === undefined) {
    return undefined;
  }
  const outcome = OUTCOMES[status];
  if (outcome === undefined) {
    return undefined;
  }
  const ends = readPushEnds(document);
  return {
    outcome: ends.length > 0 ? "built" : outcome,
    status,
    branch: readString(document.branch),
    message: readString(document.message),
    ends,
    buildLogs: readStringArray(document.buildLogs),
    runtimeLogs: readStringArray(document.runtimeLogs),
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
