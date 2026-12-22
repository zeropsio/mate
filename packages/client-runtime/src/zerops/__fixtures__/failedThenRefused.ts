import type { ReleaseRollout } from "@t3tools/shared/hqRelease";

import type { ReleaseDeployFailure } from "../groupDeploys.ts";
import type { FlowReleaseRow } from "../release.ts";

const SHA = "c".repeat(40);
const ENDED = "2026-12-11T10:05:00Z";
const FAILED = [
  { service: "api", sha: SHA, job: "51", state: "failed", reason: "build: npm ci exited 1" },
  { service: "api", sha: SHA, job: "52", state: "refused", reason: "deploy key refused" },
] satisfies ReleaseRollout["failed"];

/**
 * A release whose deploy of `api` failed in its build, and whose attempt after it HQ refused: HQ's
 * one word on it is `failed` (mate-hq `Delivery.State`), never `refused`.
 */
export const failedThenRefused = {
  rollout: {
    id: "rollout-9",
    tag: "v1.0.9",
    requestedBy: "u1",
    state: "failed",
    endedAt: ENDED,
    leftOut: [],
    failed: FAILED,
    steps: [],
    jobs: [],
  } satisfies ReleaseRollout,
  failed: FAILED,
  /** The deploys of it that failed, as production's jobs list them, the refused attempt last. */
  failures: [
    { tag: "v1.0.9", service: "api", sha: SHA },
    { tag: "v1.0.9", service: "api", sha: SHA, refused: true },
  ] satisfies ReadonlyArray<ReleaseDeployFailure>,
  /** Its row in production's history. */
  row: {
    tag: "v1.0.9",
    verdict: "approved",
    effects: [],
    tags: [],
    detail: undefined,
    line: "",
    entries: [{ service: "api", commit: SHA }],
    taggedAt: "2026-12-11T10:00:00Z",
    standing: "deploy-failed",
    word: "Deploy failed",
    rollBack: false,
    failedEntries: [{ service: "api", commit: SHA }],
  } satisfies FlowReleaseRow,
} as const;
