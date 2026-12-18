/**
 * The pull request the projects-flow harness shares. Plain
 * TypeScript, not TSX: it is no component, so no surface claims it.
 */

import type { FlowPullRequest } from "@t3tools/client-runtime/zerops";

export function pull(over: Partial<FlowPullRequest> = {}): FlowPullRequest {
  return {
    repos: [{ repo: "app", headSha: "abc" }],
    number: 1,
    title: "Greet with a fuller line",
    kind: "code",
    mateProjectId: "wren-dev",
    url: undefined,
    merged: false,
    mergedAt: undefined,
    baseBranch: "main",
    line: "app #1",
    updatedAt: undefined,
    ...over,
  };
}
