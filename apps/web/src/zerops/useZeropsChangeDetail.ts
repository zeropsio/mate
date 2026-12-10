import type { FlowPullRequest } from "@t3tools/client-runtime/zerops";
import type { ChangeLink } from "@t3tools/shared/hqChanges";

export type ReadoutPart<T> =
  | { readonly kind: "none" }
  | { readonly kind: "reading" }
  | { readonly kind: "read"; readonly value: T }
  | { readonly kind: "failed"; readonly reason: string };

export interface ZeropsChangeDetailRequest {
  readonly link: ChangeLink;
  /** The repository of the change read; HQ reads its first one without. */
  readonly repo?: string | undefined;
  readonly version?: number | undefined;
  /** The head the person is shown; a change no push reached has nothing to read. */
  readonly head: string | undefined;
  /** What `main` was as the flow last told it: the newest landed change's commit. */
  readonly main: string | undefined;
}

/**
 * The main commit of this repository, independent of merges in the application's other repos: its
 * newest landed change's commit there (`merged` is newest first).
 */
export function mergedMain(
  repository: string,
  merged: ReadonlyArray<Pick<FlowPullRequest, "repos">> | undefined,
): string | undefined {
  for (const change of merged ?? []) {
    const landed = change.repos.find(
      (entry) => entry.repo === repository && entry.mergedSha !== undefined,
    );
    if (landed !== undefined) return landed.mergedSha;
  }
  return undefined;
}
